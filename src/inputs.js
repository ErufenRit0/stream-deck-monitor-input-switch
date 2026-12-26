// Input sources as defined by the VESA MCCS standard (VCP feature 0x60, "Input Select").
// Which values a monitor really accepts is up to the manufacturer - that is why every
// action also accepts a custom value (1-255).

export const INPUT_PRESETS = [
	{ value: 15, label: "DisplayPort 1", short: "DP 1" },
	{ value: 16, label: "DisplayPort 2", short: "DP 2" },
	{ value: 17, label: "HDMI 1", short: "HDMI 1" },
	{ value: 18, label: "HDMI 2", short: "HDMI 2" },
	// Not in the basic MCCS list, but used by several manufacturers for USB-C (check your model).
	{ value: 27, label: "USB-C", short: "USB-C" },
	{ value: 3, label: "DVI 1", short: "DVI 1" },
	{ value: 4, label: "DVI 2", short: "DVI 2" },
	{ value: 1, label: "VGA 1", short: "VGA 1" },
	{ value: 2, label: "VGA 2", short: "VGA 2" },
];

export const VCP_INPUT_SOURCE = 0x60;

/** Is this a usable input value (integer 1-255)? */
export function isValidInput(value) {
	return Number.isInteger(value) && value >= 1 && value <= 255;
}

/** Short name for the touch strip, e.g. "HDMI 1" or "Input 19". */
export function shortInputLabel(value) {
	const preset = INPUT_PRESETS.find((p) => p.value === value);
	return preset ? preset.short : `Input ${value}`;
}
