import { SingletonAction } from "@elgato/streamdeck";
import { KEY_ACTION_UUID } from "./ids.js";
import { handleInspectorMessage } from "./inspector.js";
import { keySettings } from "./settings.js";

/** Key: switches a monitor to one input, or toggles between two inputs. */
export class SwitchInputKey extends SingletonAction {
	manifestId = KEY_ACTION_UUID;

	/** @param {{ ddc: import("./ddc/index.js").Ddc, queue: Function, log: { warn(m: string): void, info(m: string): void } }} deps */
	constructor(deps) {
		super();
		this.deps = deps;
	}

	async onKeyDown(ev) {
		const { ddc, queue, log } = this.deps;
		const settings = keySettings(ev.payload.settings);
		const needsSecondInput = settings.mode === "toggle";
		if (!settings.monitorId || settings.input === null || (needsSecondInput && settings.inputB === null)) {
			log.warn("Key pressed, but monitor or input is not set up.");
			return ev.action.showAlert();
		}
		try {
			await queue(async () => {
				let target = settings.input;
				if (needsSecondInput) {
					const current = await ddc.getInput(settings.monitorId);
					target = current === settings.input ? settings.inputB : settings.input;
				}
				await ddc.setInput(settings.monitorId, target);
				log.info(`Monitor ${settings.monitorLabel || settings.monitorId}: input ${target}`);
			});
			await ev.action.showOk();
		} catch (error) {
			log.warn(`Switching failed: ${error?.message ?? error}`);
			await ev.action.showAlert();
		}
	}

	onSendToPlugin(ev) {
		return handleInspectorMessage(ev, this.deps);
	}
}
