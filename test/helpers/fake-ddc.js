import { appendFileSync } from "node:fs";
import { DdcError } from "../../src/ddc/errors.js";

/** In-memory monitors that implement the same interface as the Windows backend. */
export function createFakeDdc(monitors, { log } = {}) {
	const state = new Map(monitors.map((m) => [m.id, { ...m }]));
	const note = (entry) => log && appendFileSync(log, `${JSON.stringify(entry)}\n`);
	const find = (id) => {
		const monitor = state.get(id);
		if (!monitor) throw new DdcError("not-found", "Monitor not found.");
		return monitor;
	};
	return {
		async listMonitors() {
			return [...state.values()].map(({ id, label, device }) => ({ id, label, device, model: "", name: "", width: 1920, height: 1080, primary: false }));
		},
		async getInput(id) {
			return find(id).input;
		},
		async setInput(id, value) {
			const monitor = find(id);
			if (monitor.refuse) throw new DdcError("failed", "refused");
			monitor.input = value;
			note({ set: id, value });
		},
	};
}
