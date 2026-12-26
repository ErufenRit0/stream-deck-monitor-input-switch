import streamDeck from "@elgato/streamdeck";
import { SwitchInputDial } from "./dial-action.js";
import { SwitchInputKey } from "./key-action.js";
import { createQueue } from "./queue.js";

/**
 * Registers both actions and connects to the Stream Deck app.
 * @param {{ ddc: import("./ddc/index.js").Ddc }} options
 */
export async function start({ ddc }) {
	const log = streamDeck.logger.createScope("MonitorInputSwitch");
	const deps = { ddc, queue: createQueue(), log };
	streamDeck.actions.registerAction(new SwitchInputKey(deps));
	streamDeck.actions.registerAction(new SwitchInputDial(deps));
	await streamDeck.connect();
}
