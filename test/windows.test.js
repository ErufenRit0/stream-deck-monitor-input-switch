import assert from "node:assert/strict";
import { test } from "node:test";
import { createWindowsDdc, parseDisplayDeviceId, shortDeviceName } from "../src/ddc/windows.js";
import { createFakeWindowsApi } from "./helpers/fake-windows-api.js";

const ID_A = "GSM5BE1#5&f876270&0&UID512";
const ID_B = "PHL0B3A#4&1aa2b3c&0&UID256";

function setup() {
	return {
		displays: [
			{ device: "\\\\.\\DISPLAY1", deviceId: "\\\\?\\DISPLAY#GSM5BE1#5&f876270&0&UID512#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}", width: 3440, height: 1440, primary: true, physical: [{ input: 15 }] },
			{ device: "\\\\.\\DISPLAY2", deviceId: "\\\\?\\DISPLAY#PHL0B3A#4&1aa2b3c&0&UID256#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}", deviceString: "Philips Evnia", physical: [{ input: 17 }] },
		],
	};
}

test("parseDisplayDeviceId extracts model and instance", () => {
	assert.deepEqual(parseDisplayDeviceId("\\\\?\\DISPLAY#GSM5BE1#5&f876270&0&UID512#{guid}"), { model: "GSM5BE1", instance: "5&f876270&0&UID512" });
	assert.equal(parseDisplayDeviceId(""), null);
	assert.equal(parseDisplayDeviceId(undefined), null);
	assert.equal(shortDeviceName("\\\\.\\DISPLAY2"), "DISPLAY2");
});

test("listMonitors gives stable ids and readable labels, and releases every handle", async () => {
	const api = createFakeWindowsApi(setup());
	const monitors = await createWindowsDdc(api).listMonitors();
	assert.deepEqual(
		monitors.map((m) => [m.id, m.device, m.label, m.primary]),
		[
			[ID_A, "DISPLAY1", "DISPLAY1 (GSM5BE1, 3440\u00d71440)", true],
			[ID_B, "DISPLAY2", "DISPLAY2 (PHL0B3A, 1920\u00d71080)", false],
		],
	);
	assert.equal(monitors[1].name, "Philips Evnia");
	assert.equal(api.open.size, 0);
	assert.equal(api.calls.created, api.calls.destroyed);
});

test("getInput reads VCP 0x60 and keeps only the low byte", async () => {
	const s = setup();
	s.displays[1].physical[0].input = 0x1011;
	const ddc = createWindowsDdc(createFakeWindowsApi(s));
	assert.equal(await ddc.getInput(ID_A), 15);
	assert.equal(await ddc.getInput(ID_B), 0x11);
});

test("setInput writes VCP 0x60 to the right monitor only", async () => {
	const api = createFakeWindowsApi(setup());
	const ddc = createWindowsDdc(api);
	await ddc.setInput(ID_B, 18);
	assert.deepEqual(api.calls.set, [{ code: 0x60, value: 18 }]);
	assert.equal(await ddc.getInput(ID_B), 18);
	assert.equal(await ddc.getInput(ID_A), 15);
	assert.equal(api.open.size, 0);
});

test("an unknown monitor is reported as not-found without retries", async () => {
	const api = createFakeWindowsApi(setup());
	const ddc = createWindowsDdc(api, { pauseMs: 0 });
	await assert.rejects(ddc.setInput("NOPE#1", 17), { code: "not-found" });
	await assert.rejects(ddc.getInput("NOPE#1"), { code: "not-found" });
	assert.equal(api.calls.set.length, 0);
	assert.equal(api.open.size, 0);
});

test("a monitor that refuses DDC/CI fails after the configured attempts", async () => {
	const s = setup();
	s.displays[0].physical[0].vcp = "fail";
	const api = createFakeWindowsApi(s);
	const ddc = createWindowsDdc(api, { attempts: 3, pauseMs: 0 });
	await assert.rejects(ddc.getInput(ID_A), { code: "failed" });
	assert.equal(api.calls.vcpReads, 3);
	await assert.rejects(ddc.setInput(ID_A, 17), { code: "failed" });
	assert.equal(api.open.size, 0);
});

test("a briefly busy monitor succeeds on a retry", async () => {
	const s = setup();
	s.displays[0].physical[0].vcp = "flaky";
	const api = createFakeWindowsApi(s);
	const ddc = createWindowsDdc(api, { attempts: 3, pauseMs: 0 });
	assert.equal(await ddc.getInput(ID_A), 15);
	await ddc.setInput(ID_A, 16);
	assert.deepEqual(api.calls.set, [{ code: 0x60, value: 16 }]);
});

test("several physical monitors behind one display get an index suffix", async () => {
	const s = setup();
	s.displays[0].physical = [{ input: 15 }, { input: 16 }];
	const ddc = createWindowsDdc(createFakeWindowsApi(s));
	const ids = (await ddc.listMonitors()).map((m) => m.id);
	assert.deepEqual(ids, [`${ID_A}#0`, `${ID_A}#1`, ID_B]);
});

test("a display without a PnP id falls back to the display name", async () => {
	const s = setup();
	s.displays[0].deviceId = "";
	const ddc = createWindowsDdc(createFakeWindowsApi(s));
	const [first] = await ddc.listMonitors();
	assert.equal(first.id, "\\\\.\\DISPLAY1");
	assert.equal(first.model, "");
	assert.equal(first.label, "DISPLAY1 (3440\u00d71440)");
});

test("an error inside the enumeration still releases the handles and is rethrown", async () => {
	const api = createFakeWindowsApi(setup());
	api.getMonitorInfo = () => {
		throw new Error("GetMonitorInfoW failed");
	};
	await assert.rejects(createWindowsDdc(api).listMonitors(), /GetMonitorInfoW failed/);
	assert.equal(api.open.size, 0);
});
