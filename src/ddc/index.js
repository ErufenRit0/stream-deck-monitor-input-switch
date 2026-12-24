import { DdcError } from "./errors.js";

/**
 * @typedef {object} MonitorInfo
 * @property {string} id      Stable id (PnP model + instance), saved in the action settings.
 * @property {string} label   Human-readable text for the drop-down, e.g. "DISPLAY1 (GSM5BE1, 3440x1440)".
 * @property {string} device  Display name, e.g. "DISPLAY1".
 * @property {string} model
 * @property {string} name
 * @property {number} width
 * @property {number} height
 * @property {boolean} primary
 *
 * @typedef {object} Ddc
 * @property {() => Promise<MonitorInfo[]>} listMonitors
 * @property {(id: string) => Promise<number>} getInput
 * @property {(id: string, value: number) => Promise<void>} setInput
 */

/** A stand-in that explains why monitor control is not possible. */
function unavailable(code, message, cause) {
	const fail = async () => {
		throw new DdcError(code, message, { cause });
	};
	return { listMonitors: fail, getInput: fail, setInput: fail };
}

/**
 * Loads the Windows backend. Never throws: if it cannot be loaded, every call fails
 * with a clear message instead, so the plugin stays up and can show the reason.
 * @returns {Promise<Ddc>}
 */
export async function loadDdc() {
	if (process.platform !== "win32") {
		return unavailable("unsupported", "This plugin controls monitors through Windows and does not work on other systems.");
	}
	try {
		const { default: koffi } = await import("koffi");
		const { createWindowsApi } = await import("./windows-api.js");
		const { createWindowsDdc } = await import("./windows.js");
		return createWindowsDdc(createWindowsApi(koffi));
	} catch (error) {
		return unavailable("unavailable", `The Windows monitor interface could not be loaded: ${error?.message ?? error}`, error);
	}
}
