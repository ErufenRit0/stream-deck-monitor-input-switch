// Builds the installable plugin file dist/io.github.erufenrit0.monitor-input-switch.streamDeckPlugin:
// 1. generates the texts for the property inspector (ui/locales.js),
// 2. bundles the source and the Stream Deck SDK into one file (bin/plugin.js) with esbuild,
// 3. copies the one native library we need (koffi, Windows only) next to it,
// 4. checks the plugin with Elgato's own tool (validate) and packs it (pack).
// Run: npm run build

import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { generateLocales, pluginFolder } from "./generate-locales.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bin = join(pluginFolder, "bin");
const dist = join(root, "dist");

const manifest = JSON.parse(await readFile(join(pluginFolder, "manifest.json"), "utf8"));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
if (manifest.Version !== `${pkg.version}.0`) {
	throw new Error(`manifest.json says "${manifest.Version}", but package.json says "${pkg.version}": the manifest must be "${pkg.version}.0".`);
}

// Start clean: no old build results, logs from test runs or libraries from an earlier build.
for (const folder of [bin, join(pluginFolder, "node_modules"), join(pluginFolder, "logs"), join(root, "logs"), dist]) {
	await rm(folder, { recursive: true, force: true });
}
await mkdir(bin, { recursive: true });
await mkdir(dist, { recursive: true });

await generateLocales();

await build({
	entryPoints: [join(root, "src", "plugin.js")],
	outfile: join(bin, "plugin.js"),
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node24",
	legalComments: "eof",
	// koffi contains a native library and cannot be bundled; "ws" has optional native speed-ups we do not need.
	external: ["koffi", "bufferutil", "utf-8-validate"],
	// Bundled CommonJS code needs a real `require` for Node's own modules.
	banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
	logLevel: "warning",
});
await writeFile(join(bin, "package.json"), '{ "type": "module" }\n', "utf8");

// koffi: only the few files needed on Windows (x64 and ARM64), plus its licence.
const koffiSource = join(root, "node_modules", "koffi");
const koffiTarget = join(pluginFolder, "node_modules", "koffi");
for (const file of ["index.js", "indirect.js", "package.json", "LICENSE.txt"]) {
	await cp(join(koffiSource, file), join(koffiTarget, file));
}
for (const platform of ["win32_x64", "win32_arm64"]) {
	await cp(join(koffiSource, "build", "koffi", platform, "koffi.node"), join(koffiTarget, "build", "koffi", platform, "koffi.node"));
}
await cp(join(root, "LICENSE"), join(pluginFolder, "LICENSE"));

const cli = join(root, "node_modules", "@elgato", "cli", "bin", "streamdeck.mjs");
const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit" });
run("validate", pluginFolder, "--no-update-check");
run("pack", pluginFolder, "--output", dist, "--force", "--no-update-check");
console.log(`Done: dist/${manifest.UUID}.streamDeckPlugin`);
