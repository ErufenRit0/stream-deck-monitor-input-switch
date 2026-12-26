import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import { initialSelection, moveSelection } from "./dial-state.js";
import { DIAL_ACTION_UUID } from "./ids.js";
import { handleInspectorMessage } from "./inspector.js";
import { shortInputLabel } from "./inputs.js";
import { dialSettings } from "./settings.js";

const ICON = "imgs/actions/dial/strip.png";
const APPLY_DELAY_MS = 600;
const MESSAGE_MS = 4000;

const t = (key) => streamDeck.i18n.t(key);

/**
 * Dial: rotate to choose an input, push (or tap the touch strip) to switch.
 * With "apply when rotating" the switch happens shortly after the last turn.
 */
export class SwitchInputDial extends SingletonAction {
	manifestId = DIAL_ACTION_UUID;
	/** Per action instance: { settings, index, current, busy, message, timers } */
	#states = new Map();

	/** @param {{ ddc: import("./ddc/index.js").Ddc, queue: Function, log: { warn(m: string): void, info(m: string): void } }} deps */
	constructor(deps) {
		super();
		this.deps = deps;
	}

	async onWillAppear(ev) {
		if (!ev.action.isDial()) return;
		await this.#start(ev.action, ev.payload.settings);
	}

	onWillDisappear(ev) {
		const state = this.#states.get(ev.action.id);
		if (state) {
			clearTimeout(state.applyTimer);
			clearTimeout(state.messageTimer);
			this.#states.delete(ev.action.id);
		}
	}

	async onDidReceiveSettings(ev) {
		if (!ev.action.isDial()) return;
		await this.#start(ev.action, ev.payload.settings);
	}

	async onDialRotate(ev) {
		const state = this.#states.get(ev.action.id) ?? (await this.#start(ev.action, ev.payload.settings));
		const count = state.settings.inputs.length;
		if (count === 0) return this.#draw(ev.action);
		state.index = moveSelection(state.index, count, ev.payload.ticks);
		await this.#draw(ev.action);
		if (state.settings.applyOnRotate) {
			clearTimeout(state.applyTimer);
			state.applyTimer = setTimeout(() => void this.#apply(ev.action), APPLY_DELAY_MS);
		}
	}

	async onDialDown(ev) {
		await this.#apply(ev.action);
	}

	async onTouchTap(ev) {
		await this.#apply(ev.action);
	}

	onSendToPlugin(ev) {
		return handleInspectorMessage(ev, this.deps);
	}

	async #start(action, rawSettings) {
		const previous = this.#states.get(action.id);
		clearTimeout(previous?.applyTimer);
		clearTimeout(previous?.messageTimer);
		const settings = dialSettings(rawSettings);
		const state = { settings, index: 0, current: null, busy: false, message: null, applyTimer: undefined, messageTimer: undefined };
		this.#states.set(action.id, state);
		await this.#draw(action);
		if (settings.monitorId && settings.inputs.length > 0) {
			try {
				state.current = await this.deps.queue(() => this.deps.ddc.getInput(settings.monitorId));
				state.index = initialSelection(settings.inputs, state.current);
			} catch (error) {
				this.deps.log.warn(`Reading the current input failed: ${error?.message ?? error}`);
			}
			if (this.#states.get(action.id) === state) await this.#draw(action);
		}
		return state;
	}

	async #apply(action) {
		const state = this.#states.get(action.id);
		if (!state) return;
		clearTimeout(state.applyTimer);
		const { settings } = state;
		if (!settings.monitorId || settings.inputs.length === 0) {
			await this.#message(action, state, t("Strip.NotSetUp"));
			return action.showAlert();
		}
		const target = settings.inputs[state.index];
		state.busy = true;
		await this.#draw(action);
		try {
			await this.deps.queue(() => this.deps.ddc.setInput(settings.monitorId, target));
			state.current = target;
			this.deps.log.info(`Monitor ${settings.monitorLabel || settings.monitorId}: input ${target}`);
			state.busy = false;
			await this.#draw(action);
		} catch (error) {
			this.deps.log.warn(`Switching failed: ${error?.message ?? error}`);
			state.busy = false;
			await this.#message(action, state, error?.code === "not-found" ? t("Strip.NotFound") : t("Strip.Failed"));
			await action.showAlert();
		}
	}

	/** Shows a short message instead of the input name. */
	async #message(action, state, text) {
		clearTimeout(state.messageTimer);
		state.message = text;
		state.messageTimer = setTimeout(() => {
			state.message = null;
			void this.#draw(action);
		}, MESSAGE_MS);
		state.messageTimer.unref?.();
		await this.#draw(action);
	}

	async #draw(action) {
		const state = this.#states.get(action.id);
		if (!state) return;
		const { settings } = state;
		let value;
		if (state.message) value = state.message;
		else if (state.busy) value = "\u2026";
		else if (!settings.monitorId || settings.inputs.length === 0) value = t("Strip.NotSetUp");
		else {
			const candidate = settings.inputs[state.index];
			value = candidate === state.current ? shortInputLabel(candidate) : `\u2192 ${shortInputLabel(candidate)}`;
		}
		await action.setFeedback({ title: settings.monitorLabel || t("Strip.Title"), value, icon: ICON });
	}
}
