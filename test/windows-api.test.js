// The koffi layer can only really run on Windows. What can be checked everywhere: koffi accepts
// every function signature and the structs have the sizes that Windows expects.

import assert from "node:assert/strict";
import { test } from "node:test";
import koffi from "koffi";
import { decodeWideString, SIGNATURE_TEXTS } from "../src/ddc/windows-api.js";

test("decodeWideString stops at the first NUL", () => {
	assert.equal(decodeWideString([68, 80, 0, 88, 88]), "DP");
	assert.equal(decodeWideString([72, 73]), "HI");
	assert.equal(decodeWideString([]), "");
});

test("koffi parses all Win32 signatures", () => {
	// Declare the structs the signatures refer to, exactly as windows-api.js does.
	const RECT = koffi.struct("TRECT", { left: "int32", top: "int32", right: "int32", bottom: "int32" });
	koffi.struct("MONITORINFOEXW", { cbSize: "uint32", rcMonitor: RECT, rcWork: RECT, dwFlags: "uint32", szDevice: koffi.array("uint16", 32, "Array") });
	koffi.struct("DISPLAY_DEVICEW", {
		cb: "uint32",
		DeviceName: koffi.array("uint16", 32, "Array"),
		DeviceString: koffi.array("uint16", 128, "Array"),
		StateFlags: "uint32",
		DeviceID: koffi.array("uint16", 128, "Array"),
		DeviceKey: koffi.array("uint16", 128, "Array"),
	});
	koffi.struct("PHYSICAL_MONITOR", { hPhysicalMonitor: "void *", szPhysicalMonitorDescription: koffi.array("uint16", 128, "Array") });
	// The first entry is the callback type; the others refer to it by name.
	const [callbackType, ...functions] = SIGNATURE_TEXTS;
	assert.doesNotThrow(() => koffi.proto(callbackType), callbackType);
	for (const signature of functions) {
		// A prototype and a library function share the same syntax; naming them "T_..." avoids clashes.
		assert.doesNotThrow(() => koffi.proto(signature.replace(/\b(\w+)\(/, (_, name) => `T_${name}(`)), signature);
	}
});

test("struct sizes match the Windows headers (64-bit)", { skip: process.arch !== "x64" && process.arch !== "arm64" }, () => {
	const RECT = koffi.struct("SRECT", { left: "int32", top: "int32", right: "int32", bottom: "int32" });
	const monitorInfo = koffi.struct("SMONITORINFOEXW", { cbSize: "uint32", rcMonitor: RECT, rcWork: RECT, dwFlags: "uint32", szDevice: koffi.array("uint16", 32, "Array") });
	const displayDevice = koffi.struct("SDISPLAY_DEVICEW", {
		cb: "uint32",
		DeviceName: koffi.array("uint16", 32, "Array"),
		DeviceString: koffi.array("uint16", 128, "Array"),
		StateFlags: "uint32",
		DeviceID: koffi.array("uint16", 128, "Array"),
		DeviceKey: koffi.array("uint16", 128, "Array"),
	});
	const physical = koffi.struct("SPHYSICAL_MONITOR", { hPhysicalMonitor: "void *", szPhysicalMonitorDescription: koffi.array("uint16", 128, "Array") });
	assert.equal(koffi.sizeof(RECT), 16);
	assert.equal(koffi.sizeof(monitorInfo), 104); // MONITORINFOEXW: 4 + 16 + 16 + 4 + 64
	assert.equal(koffi.sizeof(displayDevice), 840); // DISPLAY_DEVICEW: 4 + 64 + 256 + 4 + 256 + 256
	assert.equal(koffi.sizeof(physical), 264); // PHYSICAL_MONITOR: 8 + 256
});
