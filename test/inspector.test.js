// Tests the settings panels (property inspectors) in a real browser (Chromium via Playwright)
// against a made-up Stream Deck connection. Skipped when Playwright is not installed.

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generateLocales, pluginFolder } from "../scripts/generate-locales.mjs";

let chromium = null;
try {
	({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
	// not installed: tests below are skipped
}
const skip = chromium ? false : "Playwright is not installed";

const KEY_ACTION = "io.github.erufenrit0.monitor-input-switch.switch";
const DIAL_ACTION = "io.github.erufenrit0.monitor-input-switch.dial";
const MONITORS = [
	{ id: "GSM5BE1#5&f876270&0&UID512", label: "DISPLAY1 (GSM5BE1, 3440\u00d71440)", device: "DISPLAY1" },
	{ id: "PHL0B3A#4&1aa2b3c&0&UID256", label: "DISPLAY2 (PHL0B3A, 1920\u00d71080)", device: "DISPLAY2" },
];

let browser;
before(async () => {
	if (!chromium) return;
	await generateLocales();
	browser = await chromium.launch();
});
after(() => browser?.close());

/** Opens a property inspector and plays the role of the Stream Deck app. */
async function open(page, { file, action, language = "en", settings = {} }) {
	await page.addInitScript(() => {
		window.__sent = [];
		window.WebSocket = class {
			constructor() {
				window.__socket = this;
				setTimeout(() => this.dispatchEvent(new Event("open")), 0);
			}
			send(data) {
				window.__sent.push(JSON.parse(data));
			}
			addEventListener(type, listener) {
				(this.l ??= {})[type] = listener;
			}
			dispatchEvent(event) {
				this.l?.[event.type]?.(event);
			}
		};
		window.__deliver = (message) => window.__socket.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(message) }));
	});
	await page.goto(pathToFileURL(join(pluginFolder, "ui", file)).href);
	await page.evaluate(
		([action, language, settings]) =>
			window.connectElgatoStreamDeckSocket(
				1234,
				"PI-UUID",
				"registerPropertyInspector",
				JSON.stringify({ application: { language } }),
				JSON.stringify({ action, context: "ctx", payload: { settings } }),
			),
		[action, language, settings],
	);
	await page.waitForFunction(() => window.__sent.length >= 3);
	return {
		sent: () => page.evaluate(() => window.__sent),
		lastSettings: async () => (await page.evaluate(() => window.__sent)).filter((m) => m.event === "setSettings").at(-1)?.payload,
		deliverMonitors: (monitors, error) => page.evaluate((payload) => window.__deliver({ event: "sendToPropertyInspector", payload }), { event: "monitors", monitors, ...(error ? { error } : {}) }),
		deliverSettings: (settings) => page.evaluate((payload) => window.__deliver({ event: "didReceiveSettings", payload: { settings: payload } }), settings),
	};
}

const settle = (page) => page.waitForTimeout(300); // the panel saves 150 ms after the last change

test("key panel: registers, asks for monitors and saves the chosen settings", { skip }, async () => {
	const page = await browser.newPage();
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	const sd = await open(page, { file: "key.html", action: KEY_ACTION });

	const sent = await sd.sent();
	assert.deepEqual(sent[0], { event: "registerPropertyInspector", uuid: "PI-UUID" });
	assert.deepEqual(sent[1], { event: "getSettings", context: "PI-UUID" });
	assert.deepEqual(sent[2], { event: "sendToPlugin", action: KEY_ACTION, context: "PI-UUID", payload: { event: "getMonitors" } });
	assert.equal(await page.locator("#monitor option").first().textContent(), "Looking for monitors\u2026");

	await sd.deliverMonitors(MONITORS);
	assert.deepEqual(await page.locator("#monitor option").allTextContents(), ["Choose a monitor\u2026", ...MONITORS.map((m) => m.label)]);
	await page.selectOption("#monitor", MONITORS[1].id);
	await page.selectOption("#input", "17");
	await settle(page);
	assert.deepEqual(await sd.lastSettings(), {
		monitorId: MONITORS[1].id,
		monitorLabel: "DISPLAY2",
		input: "17",
		inputCustom: "",
	});

	// Toggle mode reveals the second input; a custom value reveals the number field.
	assert.equal(await page.locator("#row-input-b").isHidden(), true);
	await page.selectOption("#mode", "toggle");
	assert.equal(await page.locator("#row-input-b").isVisible(), true);
	assert.equal(await page.locator("#label-input").textContent(), "Input A");
	await page.selectOption("#input-b", "custom");
	await page.fill("#input-b-custom", "27");
	await settle(page);
	const saved = await sd.lastSettings();
	assert.equal(saved.mode, "toggle");
	assert.equal(saved.inputB, "custom");
	assert.equal(saved.inputBCustom, "27");

	await page.screenshot({ path: process.env.PI_SCREENSHOT_DIR ? join(process.env.PI_SCREENSHOT_DIR, "key-en.png") : undefined });
	assert.deepEqual(errors, []);
	await page.close();
});

test("key panel: settings from the app are shown, a missing monitor stays selectable", { skip }, async () => {
	const page = await browser.newPage();
	const sd = await open(page, {
		file: "key.html",
		action: KEY_ACTION,
		settings: { monitorId: "OLD#1", monitorLabel: "DISPLAY9", mode: "toggle", input: "15", inputB: "custom", inputBCustom: "19" },
	});
	await sd.deliverMonitors(MONITORS);
	assert.equal(await page.inputValue("#monitor"), "OLD#1");
	assert.match(await page.locator("#monitor option:checked").textContent(), /DISPLAY9 \(not found right now\)/);
	assert.equal(await page.inputValue("#mode"), "toggle");
	assert.equal(await page.inputValue("#input"), "15");
	assert.equal(await page.inputValue("#input-b"), "custom");
	assert.equal(await page.inputValue("#input-b-custom"), "19");

	// A later didReceiveSettings (e.g. after undo in the app) updates the panel.
	await sd.deliverSettings({ monitorId: MONITORS[0].id, monitorLabel: "DISPLAY1", mode: "set", input: "18" });
	assert.equal(await page.inputValue("#monitor"), MONITORS[0].id);
	assert.equal(await page.inputValue("#input"), "18");
	assert.equal(await page.locator("#row-input-b").isHidden(), true);
	await page.close();
});

test("a single monitor is chosen automatically, an error from the plugin is shown", { skip }, async () => {
	const page = await browser.newPage();
	const sd = await open(page, { file: "key.html", action: KEY_ACTION });
	await sd.deliverMonitors([MONITORS[0]]);
	await settle(page);
	assert.equal((await sd.lastSettings()).monitorId, MONITORS[0].id);
	await page.close();

	const failing = await browser.newPage();
	const sd2 = await open(failing, { file: "key.html", action: KEY_ACTION });
	await sd2.deliverMonitors([], { code: "unsupported", message: "x" });
	assert.equal(await failing.locator("#monitor-message").textContent(), "This plugin only works on Windows.");
	await sd2.deliverMonitors([]);
	assert.match(await failing.locator("#monitor-message").textContent(), /No monitor found/);
	await failing.close();
});

test("the refresh button asks the plugin again", { skip }, async () => {
	const page = await browser.newPage();
	const sd = await open(page, { file: "key.html", action: KEY_ACTION });
	await sd.deliverMonitors(MONITORS);
	await page.click("#refresh");
	const requests = (await sd.sent()).filter((m) => m.event === "sendToPlugin");
	assert.equal(requests.length, 2);
	assert.equal(await page.locator("#monitor option").first().textContent(), "Looking for monitors\u2026");
	await page.close();
});

test("dial panel: input check boxes, custom values and behaviour", { skip }, async () => {
	const page = await browser.newPage();
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	const sd = await open(page, { file: "dial.html", action: DIAL_ACTION });
	await sd.deliverMonitors(MONITORS);
	assert.equal(await page.locator("#inputs input").count(), 9);
	await page.selectOption("#monitor", MONITORS[0].id);
	await page.check("#inputs input[value='15']");
	await page.check("#inputs input[value='17']");
	await page.fill("#inputs-custom", "19, 20");
	await page.check("#apply-on-rotate");
	await settle(page);
	assert.deepEqual(await sd.lastSettings(), {
		monitorId: MONITORS[0].id,
		monitorLabel: "DISPLAY1",
		inputs: ["15", "17"],
		inputsCustom: "19, 20",
		applyOnRotate: true,
	});

	await sd.deliverSettings({ monitorId: MONITORS[0].id, monitorLabel: "DISPLAY1", inputs: ["16"], inputsCustom: "27", applyOnRotate: false });
	assert.equal(await page.isChecked("#inputs input[value='16']"), true);
	assert.equal(await page.isChecked("#inputs input[value='15']"), false);
	assert.equal(await page.inputValue("#inputs-custom"), "27");
	assert.equal(await page.isChecked("#apply-on-rotate"), false);

	await page.screenshot({ path: process.env.PI_SCREENSHOT_DIR ? join(process.env.PI_SCREENSHOT_DIR, "dial-en.png") : undefined });
	assert.deepEqual(errors, []);
	await page.close();
});

test("German texts are used when Stream Deck runs in German, and unknown languages fall back to English", { skip }, async () => {
	const page = await browser.newPage();
	const sd = await open(page, { file: "dial.html", action: DIAL_ACTION, language: "de" });
	await sd.deliverMonitors(MONITORS);
	assert.equal(await page.locator("label[for='monitor']").textContent(), "Monitor");
	assert.equal(await page.locator("#refresh").textContent(), "Aktualisieren");
	assert.equal(await page.locator("[data-i18n='PI.ApplyOnRotate']").textContent(), "Direkt nach dem Drehen umschalten");
	assert.equal(await page.locator("#monitor option").first().textContent(), "Monitor wählen …");
	await page.screenshot({ path: process.env.PI_SCREENSHOT_DIR ? join(process.env.PI_SCREENSHOT_DIR, "dial-de.png") : undefined });
	await page.close();

	const other = await browser.newPage();
	await open(other, { file: "key.html", action: KEY_ACTION, language: "ja" });
	assert.equal(await other.locator("#refresh").textContent(), "Refresh");
	await other.close();

	const keyDe = await browser.newPage();
	await open(keyDe, { file: "key.html", action: KEY_ACTION, language: "de" });
	assert.equal(await keyDe.locator("#mode option").first().textContent(), "Auf einen Eingang umschalten");
	await keyDe.close();
});
