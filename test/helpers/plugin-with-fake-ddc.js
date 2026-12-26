// Starts the real plugin code, but with in-memory monitors instead of Windows (used by the integration test).
import { start } from "../../src/start.js";
import { createFakeDdc } from "./fake-ddc.js";

await start({ ddc: createFakeDdc(JSON.parse(process.env.FAKE_MONITORS), { log: process.env.FAKE_LOG }) });
