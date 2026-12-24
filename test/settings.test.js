import assert from "node:assert/strict";
import { test } from "node:test";
import { moveSelection, initialSelection } from "../src/dial-state.js";
import { isValidInput, shortInputLabel } from "../src/inputs.js";
import { createQueue } from "../src/queue.js";
import { dialSettings, keySettings, parseCustomList, resolveInput, toInput } from "../src/settings.js";

test("toInput accepts 1-255 as number or text, nothing else", () => {
	assert.equal(toInput("17"), 17);
	assert.equal(toInput(17), 17);
	for (const bad of ["", " ", "0", "256", "-1", "1.5", "abc", null, undefined, NaN, {}, []]) assert.equal(toInput(bad), null, String(bad));
	assert.equal(isValidInput(255), true);
	assert.equal(isValidInput(0), false);
});

test("resolveInput uses the custom field only for the custom choice", () => {
	assert.equal(resolveInput("15", "99"), 15);
	assert.equal(resolveInput("custom", "99"), 99);
	assert.equal(resolveInput("custom", ""), null);
	assert.equal(resolveInput(undefined, undefined), null);
});

test("parseCustomList splits on comma, semicolon and blanks and drops invalid parts", () => {
	assert.deepEqual(parseCustomList("27, 19;20  300 x"), [27, 19, 20]);
	assert.deepEqual(parseCustomList(undefined), []);
});

test("keySettings: defaults and toggle mode", () => {
	assert.deepEqual(keySettings({}), { monitorId: "", monitorLabel: "", mode: "set", input: null, inputB: null });
	const s = keySettings({ monitorId: "GSM#1", monitorLabel: "DISPLAY1", mode: "toggle", input: "15", inputB: "custom", inputBCustom: "27" });
	assert.deepEqual(s, { monitorId: "GSM#1", monitorLabel: "DISPLAY1", mode: "toggle", input: 15, inputB: 27 });
	assert.equal(keySettings({ mode: "anything" }).mode, "set");
	assert.equal(keySettings(undefined).mode, "set");
	assert.equal(keySettings({ monitorId: 5 }).monitorId, "");
});

test("dialSettings: preset order first, then custom values, no duplicates", () => {
	const s = dialSettings({ monitorId: "M", inputs: ["17", "15", "bogus"], inputsCustom: "19, 17, 20", applyOnRotate: true });
	assert.deepEqual(s.inputs, [15, 17, 19, 20]);
	assert.equal(s.applyOnRotate, true);
	assert.deepEqual(dialSettings({}).inputs, []);
	assert.equal(dialSettings({ applyOnRotate: "yes" }).applyOnRotate, false);
	assert.deepEqual(dialSettings({ inputs: "not a list" }).inputs, []);
});

test("shortInputLabel names presets and falls back to the number", () => {
	assert.equal(shortInputLabel(17), "HDMI 1");
	assert.equal(shortInputLabel(27), "USB-C");
	assert.equal(shortInputLabel(99), "Input 99");
});

test("moveSelection wraps in both directions", () => {
	assert.equal(moveSelection(0, 3, 1), 1);
	assert.equal(moveSelection(2, 3, 1), 0);
	assert.equal(moveSelection(0, 3, -1), 2);
	assert.equal(moveSelection(1, 3, 7), 2);
	assert.equal(moveSelection(1, 3, -7), 0);
	assert.equal(moveSelection(0, 0, 5), 0);
});

test("initialSelection finds the current input or starts at the first entry", () => {
	assert.equal(initialSelection([15, 17, 27], 17), 1);
	assert.equal(initialSelection([15, 17, 27], 99), 0);
	assert.equal(initialSelection([], 17), 0);
});

test("the queue runs jobs one after another and survives a failing job", async () => {
	const queue = createQueue();
	const order = [];
	const slow = queue(async () => {
		await new Promise((r) => setTimeout(r, 30));
		order.push("slow");
	});
	const failing = queue(async () => {
		order.push("failing");
		throw new Error("boom");
	});
	const last = queue(async () => order.push("last"));
	await assert.rejects(failing, /boom/);
	await Promise.all([slow, last]);
	assert.deepEqual(order, ["slow", "failing", "last"]);
});
