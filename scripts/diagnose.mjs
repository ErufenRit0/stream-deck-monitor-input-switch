// Checks on a Windows PC, without Stream Deck, whether the plugin can talk to your monitors.
//
//   node scripts/diagnose.mjs                      lists all monitors and their current input
//   node scripts/diagnose.mjs --set <id> <value>   switches one monitor (id from the list, value 1-255)
//
// Run `npm install` once first. Include this output when you report a problem.

import { loadDdc } from "../src/ddc/index.js";
import { isValidInput, shortInputLabel } from "../src/inputs.js";

const ddc = await loadDdc();
const args = process.argv.slice(2);

try {
	if (args[0] === "--set") {
		const [, id, raw] = args;
		const value = Number(raw);
		if (!id || !isValidInput(value)) {
			console.error("Usage: node scripts/diagnose.mjs --set <monitor id> <input value 1-255>");
			process.exit(2);
		}
		await ddc.setInput(id, value);
		console.log(`Sent input ${value} (${shortInputLabel(value)}) to ${id}.`);
	} else {
		const monitors = await ddc.listMonitors();
		console.log(`Node ${process.version}, ${process.platform} ${process.arch}`);
		console.log(monitors.length === 0 ? "No monitor found." : `${monitors.length} monitor(s) found:\n`);
		for (const monitor of monitors) {
			let input;
			try {
				const value = await ddc.getInput(monitor.id);
				input = `${value} (${shortInputLabel(value)})`;
			} catch (error) {
				input = `not readable: ${error.message}`;
			}
			console.log(`${monitor.label}${monitor.primary ? " [primary]" : ""}`);
			console.log(`  id:            ${monitor.id}`);
			console.log(`  name:          ${monitor.name || "-"}`);
			console.log(`  current input: ${input}\n`);
		}
	}
} catch (error) {
	console.error(`Failed (${error.code ?? "error"}): ${error.message}`);
	process.exit(1);
}
