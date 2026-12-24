// Turns the raw settings saved by the property inspector into clean values.
// Raw settings come from a JSON file that users - or older plugin versions - may have
// edited, so nothing here trusts the shape of the data.

import { INPUT_PRESETS, isValidInput } from "./inputs.js";

/** "17" / 17 -> 17; anything else -> null. */
export function toInput(raw) {
	const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
	return typeof value === "number" && isValidInput(value) ? value : null;
}

/** Resolves a drop-down choice ("17" or "custom") plus the custom field to an input value. */
export function resolveInput(choice, custom) {
	return choice === "custom" ? toInput(custom) : toInput(choice);
}

/** "27, 19;20" -> [27, 19, 20] (invalid parts are dropped). */
export function parseCustomList(text) {
	if (typeof text !== "string") return [];
	return text
		.split(/[\s,;]+/)
		.map(toInput)
		.filter((value) => value !== null);
}

function text(raw) {
	return typeof raw === "string" ? raw : "";
}

/**
 * Settings of the key action.
 * @returns {{ monitorId: string, monitorLabel: string, mode: "set" | "toggle", input: number | null, inputB: number | null }}
 */
export function keySettings(raw = {}) {
	return {
		monitorId: text(raw.monitorId),
		monitorLabel: text(raw.monitorLabel),
		mode: raw.mode === "toggle" ? "toggle" : "set",
		input: resolveInput(raw.input, raw.inputCustom),
		inputB: resolveInput(raw.inputB, raw.inputBCustom),
	};
}

/**
 * Settings of the dial action.
 * @returns {{ monitorId: string, monitorLabel: string, inputs: number[], applyOnRotate: boolean }}
 */
export function dialSettings(raw = {}) {
	const ticked = Array.isArray(raw.inputs) ? raw.inputs.map(toInput).filter((value) => value !== null) : [];
	const inputs = [];
	// Presets first, in the order of the list, then the custom values in the order typed.
	for (const preset of INPUT_PRESETS) if (ticked.includes(preset.value)) inputs.push(preset.value);
	for (const value of [...ticked, ...parseCustomList(raw.inputsCustom)]) if (!inputs.includes(value)) inputs.push(value);
	return {
		monitorId: text(raw.monitorId),
		monitorLabel: text(raw.monitorLabel),
		inputs,
		applyOnRotate: raw.applyOnRotate === true,
	};
}
