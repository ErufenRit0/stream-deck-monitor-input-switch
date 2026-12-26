// Messages between the plugin and the property inspector (the settings panel in the Stream Deck app).

import streamDeck from "@elgato/streamdeck";

/**
 * Answers the property inspector's request for the list of monitors.
 * Request: { event: "getMonitors" }
 * Reply:   { event: "monitors", monitors: [{ id, label, device }] }  or  { event: "monitors", monitors: [], error: { code, message } }
 */
export async function handleInspectorMessage(ev, { ddc, queue, log }) {
	if (ev.payload?.event !== "getMonitors") return;
	let reply;
	try {
		const monitors = await queue(() => ddc.listMonitors());
		reply = { event: "monitors", monitors: monitors.map(({ id, label, device }) => ({ id, label, device })) };
	} catch (error) {
		log.warn(`Listing monitors failed: ${error?.message ?? error}`);
		reply = { event: "monitors", monitors: [], error: { code: error?.code ?? "failed", message: String(error?.message ?? error) } };
	}
	await streamDeck.ui.sendToPropertyInspector(reply);
}
