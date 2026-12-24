# Monitor Input Switch for Stream Deck

*[Deutsche Version: README.de.md](README.de.md)*

Switch a monitor's input source (HDMI, DisplayPort, USB-C ...) with a **key** or a **dial** on your Stream Deck.
The plugin talks to the monitor through the DDC/CI support that is built into Windows. You do not need any extra software.

| Action | What it does |
|---|---|
| **Switch Input** (key) | Switches one monitor to a chosen input, or toggles between two inputs. |
| **Input Dial** (Stream Deck +) | Turn to choose one of your inputs, push the dial or tap the touch strip to switch. Optionally it switches right after you stop turning. |

The settings panel is available in English and German and follows the language of the Stream Deck app.

> **Status: not yet tested on real hardware.**
> The Windows calls follow the same steps as a small PowerShell test that worked on a real PC and monitors. The plugin itself is covered by automated tests that use made-up monitors and a made-up Stream Deck app, but it has not been run on a real Stream Deck yet. Please report what you find (see [Troubleshooting](#troubleshooting)).

## Requirements

- Windows 10 or newer, Stream Deck software 7.1 or newer
- A monitor that supports DDC/CI and has it switched **on** (look for "DDC/CI" in the monitor's on-screen menu)
- For the dial: a Stream Deck + (the dial action needs its touch strip)

## Install

1. Download `io.github.erufenrit0.monitor-input-switch.streamDeckPlugin` from the [latest release](../../releases/latest).
2. Double-click the file. Stream Deck asks you to confirm the installation.
3. Find **Monitor Input Switch** in the action list on the right.

## Use

1. Drag **Switch Input** (or **Input Dial**) onto a key (or dial).
2. Choose the **monitor**. Monitors are named like Windows names them: `DISPLAY1` is the display Windows calls "1" in *Settings > System > Display*, followed by the model code and resolution.
3. Choose the input(s).
   - Key: "Switch to one input", or "Toggle between two inputs" (A and B; pressing switches to the one the monitor is *not* showing).
   - Dial: tick the inputs you want to cycle through. Use *Other values* for inputs that are not in the list.

### Which input value is which?

Monitors report their inputs as numbers (the VESA MCCS standard, "VCP code 0x60"). The list uses the standard values:

| Value | Input | Value | Input |
|---|---|---|---|
| 15 | DisplayPort 1 | 3 | DVI 1 |
| 16 | DisplayPort 2 | 4 | DVI 2 |
| 17 | HDMI 1 | 1 | VGA 1 |
| 18 | HDMI 2 | 2 | VGA 2 |
| 27 | USB-C (a common choice, but not part of the basic standard) | | |

Manufacturers do not always follow the table, for example the numbering of several HDMI ports, or USB-C. If an input does not work, run the diagnostic (below) while the monitor shows that input, read the "current input" value, and use it as *Other value*.

## Limits you should know

- **A monitor is only listed while Windows can see it.** Depending on the model, a monitor may disappear from this PC's list once it shows another input, so you may not be able to switch it *back* from the same PC. Run the plugin on the PC that should do the switching back as well, or use the monitor's own button.
- Some monitors answer slowly or ignore DDC/CI commands for a moment. The plugin retries a few times before it reports a failure (the key shows a warning, the dial shows "Failed").
- Docks, adapters and some KVM switches block DDC/CI.
- Windows only. The plugin does nothing on other systems.

## Troubleshooting

Run this once in a command window in the plugin's source folder (Node.js 22 or newer is required):

```
npm install
npm run diagnose
```

It lists the monitors Windows finds, their ids and their current input, without needing Stream Deck. To switch one monitor from the command line:

```
node scripts/diagnose.mjs --set <monitor id> <value>
```

The plugin writes a log file in the Stream Deck plugin folder (`%APPDATA%\Elgato\StreamDeck\Plugins\io.github.erufenrit0.monitor-input-switch.sdPlugin\logs`). When you open an issue, please include the diagnostic output, your monitor model and the log.

## Build from source

```
npm install
npm run build     # creates dist/io.github.erufenrit0.monitor-input-switch.streamDeckPlugin
npm test          # unit tests, made-up Stream Deck test, settings panel test (needs Playwright, skipped without it)
npm run icons     # recreates the PNG icons from icon-source/
```

How it works: `src/ddc/windows-api.js` is the only file that calls Windows (user32.dll and dxva2.dll) through [koffi](https://koffi.dev/). `src/ddc/windows.js` holds the logic on top of it and is tested with a made-up Windows. The actions are in `src/key-action.js` and `src/dial-action.js`, the settings panels in `io.github.erufenrit0.monitor-input-switch.sdPlugin/ui/`. Texts are in `en.json` and `de.json` (one file per language, shared by the plugin and the settings panel).

## Brightness

This plugin only switches inputs. For brightness, try [Display Brightness Control](https://github.com/Raphiiko/streamdeck-display-brightness) by Raphiiko (MIT licence).

## Licence and credits

MIT, see [LICENSE](LICENSE). Icons: [Tabler Icons](https://tabler.io/icons) (MIT, see `icon-source/`). Windows access through [koffi](https://koffi.dev/) (MIT). Stream Deck is a trademark of Corsair / Elgato; this project is not affiliated with them.
