// A made-up Windows API with a configurable set of monitors, for testing src/ddc/windows.js.

/**
 * @param {{ displays: { device: string, deviceId: string, deviceString?: string, width?: number, height?: number, primary?: boolean, physical: { description?: string, input: number, vcp?: "ok" | "fail" | "flaky" }[] }[] }} setup
 */
export function createFakeWindowsApi(setup) {
	const calls = { destroyed: 0, created: 0, set: [], vcpReads: 0 };
	const open = new Set();
	const api = {
		calls,
		open,
		enumDisplayMonitors(visit) {
			for (const display of setup.displays) {
				if (!visit(display)) return;
			}
		},
		getMonitorInfo(display) {
			const w = display.width ?? 1920;
			const h = display.height ?? 1080;
			return { device: display.device, deviceString: display.deviceString ?? "Generic PnP Monitor", left: 0, top: 0, right: w, bottom: h, primary: display.primary ?? false };
		},
		getActiveDisplayDeviceId: (device) => setup.displays.find((d) => d.device === device)?.deviceId ?? "",
		getPhysicalMonitors(display) {
			const list = display.physical.map((monitor, index) => ({ handle: { monitor, index }, description: monitor.description ?? "Generic PnP Monitor" }));
			list.forEach((entry) => open.add(entry.handle));
			calls.created += list.length;
			return list;
		},
		destroyPhysicalMonitors(list) {
			for (const entry of list) open.delete(entry.handle);
			calls.destroyed += list.length;
		},
		getVcp(handle, code) {
			calls.vcpReads++;
			if (code !== 0x60) return null;
			const { monitor } = handle;
			if (monitor.vcp === "fail") return null;
			if (monitor.vcp === "flaky" && calls.vcpReads % 2 === 1) return null;
			return { current: monitor.input, maximum: 0 };
		},
		setVcp(handle, code, value) {
			if (handle.monitor.vcp === "fail") return false;
			if (handle.monitor.vcp === "flaky" && calls.set.length === 0 && !handle.monitor.triedOnce) {
				handle.monitor.triedOnce = true;
				return false;
			}
			calls.set.push({ code, value });
			handle.monitor.input = value;
			return true;
		},
	};
	return api;
}
