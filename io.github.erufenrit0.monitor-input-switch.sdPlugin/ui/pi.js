// Property inspector: the settings panel shown in the Stream Deck app. Plain JavaScript, no libraries.
// Texts come from ui/locales.js (generated from en.json / de.json when the plugin is built).

(() => {
	const kind = document.body.dataset.kind; // "key" or "dial"
	const $ = (id) => document.getElementById(id);
	const PRESETS = window.MIS_PRESETS;
	const LOCALES = window.MIS_LOCALES;

	let socket;
	let uuid;
	let actionName;
	let language = "en";
	let settings = {};
	let monitors = null; // null = still loading
	let monitorError = null;

	const text = (key) => LOCALES[language]?.[key] ?? LOCALES.en[key] ?? key;
	const presetName = (preset) => `${preset.label} (${preset.value})`;

	function translateStaticTexts() {
		for (const element of document.querySelectorAll("[data-i18n]")) element.textContent = text(element.dataset.i18n);
		document.documentElement.lang = language;
	}

	// ---- messages to and from the Stream Deck app ----
	const send = (message) => socket.send(JSON.stringify(message));
	const requestMonitors = () => {
		monitors = null;
		monitorError = null;
		renderMonitors();
		send({ event: "sendToPlugin", action: actionName, context: uuid, payload: { event: "getMonitors" } });
	};

	let saveTimer;
	function save() {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => send({ event: "setSettings", context: uuid, payload: settings }), 150);
	}

	// ---- monitor drop-down ----
	function renderMonitors() {
		const select = $("monitor");
		select.replaceChildren();
		const add = (value, label, extra = {}) => {
			const option = new Option(label, value);
			Object.assign(option.dataset, extra);
			select.add(option);
			return option;
		};
		if (monitors === null) {
			add("", text("PI.Loading"));
			select.disabled = true;
		} else {
			select.disabled = false;
			add("", text("PI.ChooseMonitor"));
			for (const monitor of monitors) add(monitor.id, monitor.label, { device: monitor.device });
			const saved = settings.monitorId;
			if (saved && !monitors.some((monitor) => monitor.id === saved)) {
				add(saved, `${settings.monitorLabel || saved} ${text("PI.NotListed")}`, { device: settings.monitorLabel || "" });
			}
			select.value = saved || "";
			// Exactly one monitor and nothing chosen yet: pick it, there is nothing to decide.
			if (!saved && monitors.length === 1) {
				select.value = monitors[0].id;
				onMonitorChange();
			}
		}
		const message = monitorError ? text(`PI.Error.${monitorError.code}`) : monitors && monitors.length === 0 ? text("PI.NoMonitors") : "";
		$("monitor-message").textContent = message;
		$("monitor-message").hidden = message === "";
	}

	function onMonitorChange() {
		const option = $("monitor").selectedOptions[0];
		settings.monitorId = $("monitor").value;
		settings.monitorLabel = option?.dataset.device ?? "";
		save();
	}

	// ---- input drop-downs (key) / check boxes (dial) ----
	function fillInputSelect(select) {
		select.replaceChildren(new Option(text("PI.ChooseInput"), ""));
		for (const preset of PRESETS) select.add(new Option(presetName(preset), String(preset.value)));
		select.add(new Option(text("PI.Custom"), "custom"));
	}

	function bindInputPair(selectId, customId, settingKey, customKey) {
		const select = $(selectId);
		const custom = $(customId);
		fillInputSelect(select);
		const update = () => {
			custom.hidden = select.value !== "custom";
			settings[settingKey] = select.value;
			settings[customKey] = custom.value;
			save();
		};
		select.addEventListener("change", update);
		custom.addEventListener("input", update);
		return () => {
			select.value = settings[settingKey] ?? "";
			custom.value = settings[customKey] ?? "";
			custom.hidden = select.value !== "custom";
		};
	}

	function setUpKey() {
		const showA = bindInputPair("input", "input-custom", "input", "inputCustom");
		const showB = bindInputPair("input-b", "input-b-custom", "inputB", "inputBCustom");
		const modeSelect = $("mode");
		const updateMode = () => {
			$("row-input-b").hidden = modeSelect.value !== "toggle";
			$("label-input").textContent = text(modeSelect.value === "toggle" ? "PI.InputA" : "PI.Input");
		};
		modeSelect.addEventListener("change", () => {
			settings.mode = modeSelect.value;
			updateMode();
			save();
		});
		return () => {
			modeSelect.value = settings.mode === "toggle" ? "toggle" : "set";
			showA();
			showB();
			updateMode();
		};
	}

	function setUpDial() {
		const box = $("inputs");
		box.replaceChildren();
		for (const preset of PRESETS) {
			const label = document.createElement("label");
			label.className = "check";
			const input = document.createElement("input");
			input.type = "checkbox";
			input.value = String(preset.value);
			label.append(input, document.createTextNode(presetName(preset)));
			box.append(label);
		}
		box.addEventListener("change", () => {
			settings.inputs = [...box.querySelectorAll("input:checked")].map((input) => input.value);
			save();
		});
		$("inputs-custom").addEventListener("input", () => {
			settings.inputsCustom = $("inputs-custom").value;
			save();
		});
		$("apply-on-rotate").addEventListener("change", () => {
			settings.applyOnRotate = $("apply-on-rotate").checked;
			save();
		});
		return () => {
			const ticked = Array.isArray(settings.inputs) ? settings.inputs.map(String) : [];
			for (const input of box.querySelectorAll("input")) input.checked = ticked.includes(input.value);
			$("inputs-custom").value = settings.inputsCustom ?? "";
			$("apply-on-rotate").checked = settings.applyOnRotate === true;
		};
	}

	// ---- start-up ----
	let showSettings = () => {};

	window.connectElgatoStreamDeckSocket = (port, inspectorUuid, registerEvent, info, actionInfo) => {
		uuid = inspectorUuid;
		actionName = JSON.parse(actionInfo).action;
		language = String(JSON.parse(info).application?.language ?? "en").split(/[-_]/)[0];
		settings = JSON.parse(actionInfo).payload?.settings ?? {};
		translateStaticTexts();
		fillStaticParts();

		socket = new WebSocket(`ws://127.0.0.1:${port}`);
		socket.addEventListener("open", () => {
			send({ event: registerEvent, uuid });
			send({ event: "getSettings", context: uuid });
			requestMonitors();
		});
		socket.addEventListener("message", (event) => {
			const message = JSON.parse(event.data);
			if (message.event === "didReceiveSettings") {
				settings = message.payload?.settings ?? {};
				showSettings();
				renderMonitors();
			} else if (message.event === "sendToPropertyInspector" && message.payload?.event === "monitors") {
				monitors = message.payload.monitors ?? [];
				monitorError = message.payload.error ?? null;
				renderMonitors();
			}
		});
	};

	function fillStaticParts() {
		$("monitor").addEventListener("change", onMonitorChange);
		$("refresh").addEventListener("click", requestMonitors);
		showSettings = kind === "key" ? setUpKey() : setUpDial();
		showSettings();
	}
})();
