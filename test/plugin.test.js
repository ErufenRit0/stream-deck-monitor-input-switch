// Full test: starts the real plugin (from source with made-up monitors, and the built bin/plugin.js)
// and talks to it like the Stream Deck app does, over a WebSocket.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pluginFolder = join(root, "io.github.erufenrit0.monitor-input-switch.sdPlugin");
const KEY = "io.github.erufenrit0.monitor-input-switch.switch";
const DIAL = "io.github.erufenrit0.monitor-input-switch.dial";

const waitFor = async (condition, what, ms = 8000) => {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const value = await condition();
		if (value) return value;
		await new Promise((r) => setTimeout(r, 20));
	}
	throw new Error(`Timeout: ${what}`);
};

/** Starts the plugin process and returns helpers to play the Stream Deck app. */
async function launch(entryFile, { language = "en", monitors = [], env = {} } = {}) {
	const folder = await mkdtemp(join(tmpdir(), "mis-"));
	const log = join(folder, "calls.log");
	await writeFile(log, "");
	const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
	await new Promise((resolve) => server.once("listening", resolve));
	const received = [];
	let connection;
	server.on("connection", (ws) => {
		connection = ws;
		ws.on("message", (data) => received.push(JSON.parse(data.toString())));
	});
	const info = {
		application: { font: "Segoe UI", language, platform: "windows", platformVersion: "10.0.0", version: "7.1.0.22000" },
		plugin: { uuid: "io.github.erufenrit0.monitor-input-switch", version: "1.0.0.0" },
		devicePixelRatio: 1,
		colors: {},
		devices: [{ id: "dev1", name: "Stream Deck +", size: { columns: 4, rows: 2 }, type: 7 }],
	};
	const child = spawn(process.execPath, [entryFile, "-port", String(server.address().port), "-pluginUUID", "TESTUUID", "-registerEvent", "registerPlugin", "-info", JSON.stringify(info)], {
		cwd: pluginFolder,
		env: { ...process.env, FAKE_MONITORS: JSON.stringify(monitors), FAKE_LOG: log, ...env },
		stdio: ["ignore", "ignore", "pipe"],
	});
	let stderr = "";
	child.stderr.on("data", (d) => (stderr += d));
	const exited = new Promise((resolve) => child.once("exit", resolve));
	const stop = async () => {
		// Cut every connection and kill the process for sure, then wait: a leftover process or socket
		// would keep the test run from ending.
		for (const client of server.clients) client.terminate();
		if (child.exitCode === null && child.signalCode === null) {
			child.kill("SIGKILL");
			await exited;
		}
		await new Promise((resolve) => server.close(resolve));
	};
	try {
		await waitFor(() => received.length > 0, "plugin registers");
		assert.deepEqual(received[0], { event: "registerPlugin", uuid: "TESTUUID" });
	} catch (error) {
		await stop(); // never leave the plugin process behind
		throw error;
	}

	const send = (action, event, context, payload = {}, controller = "Keypad") =>
		connection.send(JSON.stringify({ action, event, context, device: "dev1", payload: { controller, coordinates: { column: 0, row: 0 }, settings: {}, ...payload } }));
	return {
		received,
		stderr: () => stderr,
		// Like the real app, announce each key (willAppear) before pressing it; the SDK ignores unknown keys.
		sendKey: (event, context, settings) => send(KEY, event, context, { settings, state: 0, isInMultiAction: false }),
		appearKey: (context, settings) => send(KEY, "willAppear", context, { settings, state: 0, isInMultiAction: false }),
		sendDial: (event, context, payload) => send(DIAL, event, context, payload, "Encoder"),
		sendRaw: (message) => connection.send(JSON.stringify(message)),
		/** Latest setFeedback payload of a dial. */
		feedback: (context) => [...received].reverse().find((m) => m.event === "setFeedback" && m.context === context)?.payload,
		count: (event, context) => received.filter((m) => m.event === event && m.context === context).length,
		calls: async () =>
			(await readFile(log, "utf8"))
				.split("\n")
				.filter(Boolean)
				.map((line) => JSON.parse(line)),
		stop,
	};
}

const MONITORS = [
	{ id: "M1", label: "DISPLAY1 (A, 1920x1080)", device: "DISPLAY1", input: 15 },
	{ id: "M2", label: "DISPLAY2 (B, 1920x1080)", device: "DISPLAY2", input: 17 },
];

async function exercisePlugin(entryFile) {
	const app = await launch(entryFile, { monitors: MONITORS });
	try {
		// ---- Dial: appears, shows the current input, rotates (with wrap-around), pushes ----
		const dialSettings = { monitorId: "M1", monitorLabel: "DISPLAY1", inputs: ["15", "17"], inputsCustom: "27" };
		app.sendDial("willAppear", "dial1", { settings: dialSettings });
		await waitFor(() => app.feedback("dial1")?.value === "DP 1", "dial shows the current input");
		assert.equal(app.feedback("dial1").title, "DISPLAY1");
		assert.equal(app.feedback("dial1").icon, "imgs/actions/dial/strip.png");

		app.sendDial("dialRotate", "dial1", { settings: dialSettings, pressed: false, ticks: 1 });
		await waitFor(() => app.feedback("dial1")?.value === "\u2192 HDMI 1", "rotate shows the pending input");
		app.sendDial("dialRotate", "dial1", { settings: dialSettings, pressed: false, ticks: 2 }); // HDMI 1 -> USB-C -> DP 1 (wraps)
		await waitFor(() => app.feedback("dial1")?.value === "DP 1", "rotation wraps around to the current input");
		assert.deepEqual(await app.calls(), [], "rotating alone must not switch anything");

		app.sendDial("dialRotate", "dial1", { settings: dialSettings, pressed: false, ticks: -1 }); // DP 1 -> USB-C (27)
		await waitFor(() => app.feedback("dial1")?.value === "\u2192 USB-C", "backwards rotation");
		app.sendDial("dialDown", "dial1", { settings: dialSettings });
		await waitFor(async () => (await app.calls()).length === 1, "push switches the monitor");
		assert.deepEqual(await app.calls(), [{ set: "M1", value: 27 }]);
		await waitFor(() => app.feedback("dial1")?.value === "USB-C", "strip shows the new current input");

		// Touch strip tap switches as well.
		app.sendDial("dialRotate", "dial1", { settings: dialSettings, pressed: false, ticks: 1 });
		await waitFor(() => app.feedback("dial1")?.value === "\u2192 DP 1", "next input");
		app.sendRaw({ action: DIAL, event: "touchTap", context: "dial1", device: "dev1", payload: { controller: "Encoder", coordinates: { column: 0, row: 0 }, settings: dialSettings, hold: false, tapPos: [10, 10] } });
		await waitFor(async () => (await app.calls()).length === 2, "tap switches the monitor");
		assert.deepEqual((await app.calls())[1], { set: "M1", value: 15 });

		// ---- Dial with "apply when rotating" ----
		const autoSettings = { monitorId: "M2", monitorLabel: "DISPLAY2", inputs: ["15", "17"], applyOnRotate: true };
		app.sendDial("willAppear", "dial2", { settings: autoSettings });
		await waitFor(() => app.feedback("dial2")?.value === "HDMI 1", "second dial shows HDMI 1");
		app.sendDial("dialRotate", "dial2", { settings: autoSettings, pressed: false, ticks: 1 });
		await waitFor(() => app.feedback("dial2")?.value === "\u2192 DP 1", "pending shown first");
		assert.equal((await app.calls()).length, 2, "not switched yet (waiting for the turning to stop)");
		await waitFor(async () => (await app.calls()).length === 3, "switched after the delay");
		assert.deepEqual((await app.calls())[2], { set: "M2", value: 15 });
		await waitFor(() => app.feedback("dial2")?.value === "DP 1", "strip shows DP 1 after switching");

		// ---- Dial problems: monitor missing, monitor refuses, nothing set up ----
		const goneSettings = { monitorId: "GONE", monitorLabel: "DISPLAY7", inputs: ["15"] };
		app.sendDial("willAppear", "dial3", { settings: goneSettings });
		await waitFor(() => app.feedback("dial3")?.title === "DISPLAY7", "dial for a missing monitor still draws");
		app.sendDial("dialDown", "dial3", { settings: goneSettings });
		await waitFor(() => app.feedback("dial3")?.value === "Not found", "missing monitor message");
		await waitFor(() => app.count("showAlert", "dial3") === 1, "alert on the dial");

		app.sendDial("willAppear", "dial4", { settings: {} });
		await waitFor(() => app.feedback("dial4")?.value === "Set up first", "unconfigured dial");

		// ---- Key: set, toggle, not set up, refused ----
		const setKey = { monitorId: "M2", mode: "set", input: "16" };
		app.appearKey("key1", setKey);
		app.sendKey("keyDown", "key1", setKey);
		await waitFor(async () => (await app.calls()).length === 4, "key switches");
		assert.deepEqual((await app.calls())[3], { set: "M2", value: 16 });
		await waitFor(() => app.count("showOk", "key1") === 1, "key shows OK");

		const toggle = { monitorId: "M2", mode: "toggle", input: "16", inputB: "custom", inputBCustom: "19" };
		app.appearKey("key2", toggle);
		app.sendKey("keyDown", "key2", toggle); // currently 16 -> B (19)
		await waitFor(async () => (await app.calls()).length === 5, "toggle to B");
		app.sendKey("keyDown", "key2", toggle); // currently 19 -> A (16)
		await waitFor(async () => (await app.calls()).length === 6, "toggle back to A");
		assert.deepEqual((await app.calls()).slice(4), [
			{ set: "M2", value: 19 },
			{ set: "M2", value: 16 },
		]);

		app.appearKey("key3", {});
		app.sendKey("keyDown", "key3", { monitorId: "M2", mode: "set" });
		await waitFor(() => app.count("showAlert", "key3") === 1, "key without input alerts");
		app.appearKey("key4", {});
		app.sendKey("keyDown", "key4", { monitorId: "NOPE", mode: "set", input: "15" });
		await waitFor(() => app.count("showAlert", "key4") === 1, "key for a missing monitor alerts");
		app.appearKey("key5", {});
		app.sendKey("keyDown", "key5", { monitorId: "M2", mode: "toggle", input: "15" });
		await waitFor(() => app.count("showAlert", "key5") === 1, "toggle without second input alerts");
		assert.equal((await app.calls()).length, 6, "failed presses switch nothing");

		// ---- Property inspector asks for the monitor list ----
		app.sendRaw({ action: KEY, event: "propertyInspectorDidAppear", context: "key1", device: "dev1" });
		app.sendRaw({ action: KEY, event: "sendToPlugin", context: "key1", payload: { event: "getMonitors" } });
		const reply = await waitFor(() => app.received.find((m) => m.event === "sendToPropertyInspector"), "monitor list reply");
		assert.deepEqual(reply.payload, {
			event: "monitors",
			monitors: MONITORS.map(({ id, label, device }) => ({ id, label, device })),
		});
	} finally {
		await app.stop();
	}
	assert.doesNotMatch(app.stderr(), /Error/, app.stderr());
}

test("plugin from source, with made-up monitors", () => exercisePlugin(join(root, "test", "helpers", "plugin-with-fake-ddc.js")));

const built = join(pluginFolder, "bin", "plugin.js");
const builtSkip = !existsSync(built) && "not built (npm run build)";

// Off Windows the real entry point has no monitor backend: the plugin must stay up and say so.
for (const [language, notSetUp] of [
	["en", "Set up first"],
	["de", "Erst einrichten"],
]) {
	test(`built plugin (${language}): starts, registers, explains missing Windows support`, { skip: builtSkip || (process.platform === "win32" && "needs a non-Windows system") }, async () => {
		const app = await launch(built, { language });
		try {
			app.sendDial("willAppear", "dial1", { settings: {} });
			await waitFor(() => app.feedback("dial1")?.value === notSetUp, "translated strip text from en.json / de.json");
			app.appearKey("key1", {});
			app.sendKey("keyDown", "key1", { monitorId: "M", mode: "set", input: "15" });
			await waitFor(() => app.count("showAlert", "key1") === 1, "alert instead of a crash");
			app.sendRaw({ action: KEY, event: "propertyInspectorDidAppear", context: "key1", device: "dev1" });
			app.sendRaw({ action: KEY, event: "sendToPlugin", context: "key1", payload: { event: "getMonitors" } });
			const reply = await waitFor(() => app.received.find((m) => m.event === "sendToPropertyInspector"), "monitor list reply");
			assert.equal(reply.payload.error.code, "unsupported");
			assert.deepEqual(reply.payload.monitors, []);
		} finally {
			await app.stop();
		}
	});
}
