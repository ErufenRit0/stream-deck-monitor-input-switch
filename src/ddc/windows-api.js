// The only file that talks to Windows. It binds the few Win32 functions we need with koffi
// (a small, MIT-licensed library that calls native functions) and hides all of koffi's
// details behind plain JavaScript values. Needs Windows: loading the DLLs fails elsewhere.
//
// Functions used (Microsoft documentation):
//   user32.dll  EnumDisplayMonitors, GetMonitorInfoW, EnumDisplayDevicesW
//   dxva2.dll   GetPhysicalMonitorsFromHMONITOR, DestroyPhysicalMonitors,
//               GetVCPFeatureAndVCPFeatureReply, SetVCPFeature
//
// Note: BOOL in Windows is a 32-bit int, so every BOOL is declared as `int` here.

/**
 * @typedef {object} WindowsApi
 * @property {(visit: (hMonitor: unknown) => boolean) => void} enumDisplayMonitors  `visit` returns false to stop.
 * @property {(hMonitor: unknown) => { device: string, deviceString: string, left: number, top: number, right: number, bottom: number, primary: boolean }} getMonitorInfo
 * @property {(gdiName: string) => string} getActiveDisplayDeviceId  PnP device id of the active monitor on this display, or "".
 * @property {(hMonitor: unknown) => { handle: unknown, description: string }[]} getPhysicalMonitors
 * @property {(physical: { handle: unknown }[]) => void} destroyPhysicalMonitors
 * @property {(handle: unknown, code: number) => { current: number, maximum: number } | null} getVcp
 * @property {(handle: unknown, code: number, value: number) => boolean} setVcp
 */

const SIGNATURES = {
	enumDisplayMonitors: ["user32.dll", "int __stdcall EnumDisplayMonitors(void *hdc, void *lprcClip, MonitorEnumProc *lpfnEnum, intptr dwData)"],
	getMonitorInfo: ["user32.dll", "int __stdcall GetMonitorInfoW(void *hMonitor, _Inout_ MONITORINFOEXW *lpmi)"],
	enumDisplayDevices: ["user32.dll", "int __stdcall EnumDisplayDevicesW(str16 lpDevice, uint32 iDevNum, _Inout_ DISPLAY_DEVICEW *lpDisplayDevice, uint32 dwFlags)"],
	getNumberOfPhysicalMonitors: ["dxva2.dll", "int __stdcall GetNumberOfPhysicalMonitorsFromHMONITOR(void *hMonitor, _Out_ uint32 *pdwNumberOfPhysicalMonitors)"],
	getPhysicalMonitors: ["dxva2.dll", "int __stdcall GetPhysicalMonitorsFromHMONITOR(void *hMonitor, uint32 dwPhysicalMonitorArraySize, _Out_ PHYSICAL_MONITOR *pPhysicalMonitorArray)"],
	destroyPhysicalMonitors: ["dxva2.dll", "int __stdcall DestroyPhysicalMonitors(uint32 dwPhysicalMonitorArraySize, PHYSICAL_MONITOR *pPhysicalMonitorArray)"],
	getVcp: ["dxva2.dll", "int __stdcall GetVCPFeatureAndVCPFeatureReply(void *hMonitor, uint8 bVCPCode, _Out_ uint32 *pvct, _Out_ uint32 *pdwCurrentValue, _Out_ uint32 *pdwMaximumValue)"],
	setVcp: ["dxva2.dll", "int __stdcall SetVCPFeature(void *hMonitor, uint8 bVCPCode, uint32 dwNewValue)"],
};

const MONITOR_PROTO = "int __stdcall MonitorEnumProc(void *hMonitor, void *hdcMonitor, void *lprcMonitor, intptr lParam)";
const DISPLAY_DEVICE_ACTIVE = 0x1;
const EDD_GET_DEVICE_INTERFACE_NAME = 0x1;
const MONITORINFOF_PRIMARY = 0x1;
const DISPLAY_DEVICES_PER_MONITOR = 10;

/** Signatures are exported so a test can check that koffi accepts them. */
export const SIGNATURE_TEXTS = [MONITOR_PROTO, ...Object.values(SIGNATURES).map(([, text]) => text)];

/** Decodes a NUL-terminated UTF-16 array (as koffi returns it) to a string. */
export function decodeWideString(units) {
	const end = units.indexOf(0);
	return String.fromCharCode(...(end >= 0 ? units.slice(0, end) : units));
}

/**
 * @param {typeof import("koffi")} koffi
 * @returns {WindowsApi}
 */
export function createWindowsApi(koffi) {
	const RECT = koffi.struct("RECT", { left: "int32", top: "int32", right: "int32", bottom: "int32" });
	const MONITORINFOEXW = koffi.struct("MONITORINFOEXW", {
		cbSize: "uint32",
		rcMonitor: RECT,
		rcWork: RECT,
		dwFlags: "uint32",
		szDevice: koffi.array("uint16", 32, "Array"),
	});
	const DISPLAY_DEVICEW = koffi.struct("DISPLAY_DEVICEW", {
		cb: "uint32",
		DeviceName: koffi.array("uint16", 32, "Array"),
		DeviceString: koffi.array("uint16", 128, "Array"),
		StateFlags: "uint32",
		DeviceID: koffi.array("uint16", 128, "Array"),
		DeviceKey: koffi.array("uint16", 128, "Array"),
	});
	const PHYSICAL_MONITOR = koffi.struct("PHYSICAL_MONITOR", {
		hPhysicalMonitor: "void *",
		szPhysicalMonitorDescription: koffi.array("uint16", 128, "Array"),
	});
	const MonitorEnumProc = koffi.proto(MONITOR_PROTO);

	const libraries = new Map();
	const fn = {};
	for (const [name, [dll, signature]] of Object.entries(SIGNATURES)) {
		if (!libraries.has(dll)) libraries.set(dll, koffi.load(dll));
		fn[name] = libraries.get(dll).func(signature);
	}

	const zeros = (count) => new Array(count).fill(0);

	/** The active monitor attached to a display (e.g. "\\\\.\\DISPLAY1"): its PnP device id and name. */
	function activeDisplayDevice(gdiName) {
		for (let index = 0; index < DISPLAY_DEVICES_PER_MONITOR; index++) {
			const device = {
				cb: koffi.sizeof(DISPLAY_DEVICEW),
				DeviceName: zeros(32),
				DeviceString: zeros(128),
				StateFlags: 0,
				DeviceID: zeros(128),
				DeviceKey: zeros(128),
			};
			if (!fn.enumDisplayDevices(gdiName, index, device, EDD_GET_DEVICE_INTERFACE_NAME)) continue;
			if (device.StateFlags & DISPLAY_DEVICE_ACTIVE) {
				return { id: decodeWideString(device.DeviceID), name: decodeWideString(device.DeviceString) };
			}
		}
		return null;
	}

	return {
		enumDisplayMonitors(visit) {
			const callback = koffi.register((hMonitor) => (visit(hMonitor) ? 1 : 0), koffi.pointer(MonitorEnumProc));
			try {
				fn.enumDisplayMonitors(null, null, callback, 0);
			} finally {
				koffi.unregister(callback);
			}
		},

		getMonitorInfo(hMonitor) {
			const info = {
				cbSize: koffi.sizeof(MONITORINFOEXW),
				rcMonitor: { left: 0, top: 0, right: 0, bottom: 0 },
				rcWork: { left: 0, top: 0, right: 0, bottom: 0 },
				dwFlags: 0,
				szDevice: zeros(32),
			};
			if (!fn.getMonitorInfo(hMonitor, info)) throw new Error("GetMonitorInfoW failed");
			const device = decodeWideString(info.szDevice);
			return {
				device,
				deviceString: activeDisplayDevice(device)?.name ?? "",
				left: info.rcMonitor.left,
				top: info.rcMonitor.top,
				right: info.rcMonitor.right,
				bottom: info.rcMonitor.bottom,
				primary: (info.dwFlags & MONITORINFOF_PRIMARY) !== 0,
			};
		},

		getActiveDisplayDeviceId(gdiName) {
			return activeDisplayDevice(gdiName)?.id ?? "";
		},

		getPhysicalMonitors(hMonitor) {
			const count = [0];
			if (!fn.getNumberOfPhysicalMonitors(hMonitor, count) || count[0] === 0) return [];
			const buffer = koffi.alloc(PHYSICAL_MONITOR, count[0]);
			try {
				if (!fn.getPhysicalMonitors(hMonitor, count[0], buffer)) {
					koffi.free(buffer);
					return [];
				}
				const entries = koffi.decode(buffer, PHYSICAL_MONITOR, count[0]);
				const result = entries.map((entry) => ({
					handle: entry.hPhysicalMonitor,
					description: decodeWideString(entry.szPhysicalMonitorDescription),
				}));
				// Keep the raw buffer: DestroyPhysicalMonitors needs the same array again.
				result.buffer = buffer;
				result.count = count[0];
				return result;
			} catch (error) {
				koffi.free(buffer);
				throw error;
			}
		},

		destroyPhysicalMonitors(physical) {
			fn.destroyPhysicalMonitors(physical.count, physical.buffer);
			koffi.free(physical.buffer);
		},

		getVcp(handle, code) {
			const type = [0];
			const current = [0];
			const maximum = [0];
			return fn.getVcp(handle, code, type, current, maximum) ? { current: current[0], maximum: maximum[0] } : null;
		},

		setVcp(handle, code, value) {
			return fn.setVcp(handle, code, value) !== 0;
		},
	};
}
