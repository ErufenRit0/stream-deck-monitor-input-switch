// Monitor control on top of a thin Windows API object (see windows-api.js).
//
// All Windows calls happen inside the monitor enumeration callback, exactly one monitor
// at a time. The API object is injected, so this logic can be tested without Windows.

import { VCP_INPUT_SOURCE } from "../inputs.js";
import { DdcError } from "./errors.js";

const ATTEMPTS = 3;
const PAUSE_BETWEEN_ATTEMPTS_MS = 150;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * "\\?\DISPLAY#GSM5BE1#5&f876270&0&UID512#{e6f07b5f-...}" -> { model: "GSM5BE1", instance: "5&f876270&0&UID512" }
 * @returns {{ model: string, instance: string } | null}
 */
export function parseDisplayDeviceId(deviceId) {
	const match = /DISPLAY#([^#]+)#([^#]+)#/i.exec(deviceId ?? "");
	return match ? { model: match[1], instance: match[2] } : null;
}

/** "\\.\DISPLAY2" -> "DISPLAY2" */
export function shortDeviceName(gdiName) {
	return String(gdiName ?? "").replace(/^\\\\\.\\/, "");
}

/**
 * Walks over all physical monitors. `visit(info, handle)` returns `true` to stop.
 * Handles are only valid inside `visit`.
 */
function visitMonitors(api, visit) {
	let failure;
	api.enumDisplayMonitors((hMonitor) => {
		let stop = false;
		let physical = [];
		try {
			const display = api.getMonitorInfo(hMonitor);
			const pnp = parseDisplayDeviceId(api.getActiveDisplayDeviceId(display.device));
			physical = api.getPhysicalMonitors(hMonitor);
			for (let index = 0; index < physical.length && !stop; index++) {
				const suffix = physical.length > 1 ? `#${index}` : "";
				const info = {
					// Stable across restarts and re-plugging into the same port (unlike "DISPLAY1").
					id: pnp ? `${pnp.model}#${pnp.instance}${suffix}` : `${display.device}${suffix}`,
					device: shortDeviceName(display.device),
					model: pnp?.model ?? "",
					name: display.deviceString || physical[index].description || "",
					width: display.right - display.left,
					height: display.bottom - display.top,
					primary: display.primary,
				};
				stop = visit(info, physical[index].handle) === true;
			}
		} catch (error) {
			failure = error;
			stop = true;
		} finally {
			try {
				if (physical.length > 0) api.destroyPhysicalMonitors(physical);
			} catch (error) {
				failure ??= error;
			}
		}
		return !stop;
	});
	if (failure) throw failure;
}

function labelOf(info) {
	const details = [info.model, `${info.width}\u00d7${info.height}`].filter(Boolean).join(", ");
	return `${info.device} (${details})`;
}

/**
 * @param {import("./windows-api.js").WindowsApi} api
 * @returns {import("./index.js").Ddc}
 */
export function createWindowsDdc(api, { attempts = ATTEMPTS, pauseMs = PAUSE_BETWEEN_ATTEMPTS_MS } = {}) {
	/** Runs `action(handle)` on the monitor with this id; resolves to `{ found, result }`. */
	function onMonitor(id, action) {
		let outcome = { found: false, result: undefined };
		visitMonitors(api, (info, handle) => {
			if (info.id !== id) return false;
			outcome = { found: true, result: action(handle) };
			return true;
		});
		return outcome;
	}

	/** DDC/CI requests fail now and then (the monitor is busy), so they are retried. */
	async function withRetries(id, action, failureMessage) {
		for (let attempt = 1; attempt <= attempts; attempt++) {
			const { found, result } = onMonitor(id, action);
			if (!found) throw new DdcError("not-found", "Monitor not found. It may be switched off or showing another input.");
			if (result !== null) return result;
			if (attempt < attempts) await sleep(pauseMs);
		}
		throw new DdcError("failed", failureMessage);
	}

	return {
		async listMonitors() {
			const monitors = [];
			visitMonitors(api, (info) => {
				monitors.push({ ...info, label: labelOf(info) });
			});
			return monitors;
		},

		getInput(id) {
			return withRetries(
				id,
				(handle) => {
					const reply = api.getVcp(handle, VCP_INPUT_SOURCE);
					// Only the low byte carries the input number.
					return reply === null ? null : reply.current & 0xff;
				},
				"The monitor did not report its current input (DDC/CI may be switched off in the monitor menu).",
			);
		},

		async setInput(id, value) {
			await withRetries(
				id,
				(handle) => (api.setVcp(handle, VCP_INPUT_SOURCE, value) ? true : null),
				"The monitor did not accept the new input (DDC/CI may be switched off in the monitor menu, or it does not know this input value).",
			);
		},
	};
}
