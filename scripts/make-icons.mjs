// Creates every PNG image of the plugin from the open-source icons in icon-source/ (Tabler Icons, MIT).
// Run: npm run icons
//
// Following Elgato's guidelines, list and category icons are white on transparent (the Stream Deck
// app shows them on a dark background). The plugin icon gets a dark square so it is also readable
// on light backgrounds. "@2x" files are the high-resolution variants.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const images = join(root, "io.github.erufenrit0.monitor-input-switch.sdPlugin", "imgs");

/** Only the drawing elements of a Tabler SVG; the wrapper (colour, size, background) is built here. */
async function shapes(file) {
	const original = await readFile(join(root, "icon-source", file), "utf8");
	const paths = [...original.matchAll(/<path\b[^>]*\/>/g)].map((m) => m[0]).filter((p) => !p.includes('stroke="none"'));
	if (paths.length === 0) throw new Error(`No drawing elements found in ${file}`);
	return paths.join("");
}

function svg(paths, { color = "#ffffff", background = null, margin = 3 }) {
	// Tabler's grid is 24 x 24; the margin keeps the drawing away from the edge.
	const scale = (24 - 2 * margin) / 24;
	const fill = background ? `<rect width="24" height="24" rx="4" fill="${background}"/>` : "";
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${fill}` +
		`<g transform="translate(${margin} ${margin}) scale(${scale})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`
	);
}

async function write(name, size, source) {
	const png = new Resvg(source, { fitTo: { mode: "width", value: size } }).render().asPng();
	const target = join(images, name);
	await mkdir(dirname(target), { recursive: true });
	await writeFile(target, png);
	console.log("written:", name);
}

const key = await shapes("tabler_device-desktop-share.svg");
const dial = await shapes("tabler_screen-share.svg");
const white = { color: "#ffffff" };

for (const [name, size, paths, options] of [
	["plugin", 256, key, { background: "#1f2933", margin: 4 }],
	["category", 28, key, white],
	["actions/key/list", 20, key, white],
	["actions/key/key", 72, key, white],
	["actions/dial/list", 20, dial, white],
	["actions/dial/dial", 72, dial, white],
]) {
	await write(`${name}.png`, size, svg(paths, options));
	await write(`${name}@2x.png`, size * 2, svg(paths, options));
}
// Small image on the touch strip (single resolution, 48 px)
await write("actions/dial/strip.png", 48, svg(dial, white));
