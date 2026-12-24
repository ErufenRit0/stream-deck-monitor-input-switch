# Monitor Input Switch für Stream Deck

*[English version: README.md](README.md)*

Schalte den Eingang eines Monitors (HDMI, DisplayPort, USB-C ...) mit einer **Taste** oder einem **Drehregler** am Stream Deck um.
Das Plugin spricht den Monitor über die DDC/CI-Unterstützung an, die in Windows eingebaut ist. Zusätzliche Software ist nicht nötig.

| Aktion | Was sie tut |
|---|---|
| **Eingang umschalten** (Taste) | Schaltet einen Monitor auf einen gewählten Eingang um oder wechselt zwischen zwei Eingängen. |
| **Eingangs-Drehregler** (Stream Deck +) | Drehen wählt einen deiner Eingänge, Drücken des Reglers oder Antippen der Touch-Leiste schaltet um. Auf Wunsch schaltet er direkt um, sobald du aufhörst zu drehen. |

Das Einstellungsfenster gibt es auf Deutsch und Englisch; es folgt der Sprache der Stream-Deck-Software.

> **Stand: noch nicht auf echter Hardware getestet.**
> Die Windows-Aufrufe folgen denselben Schritten wie ein kleiner PowerShell-Test, der an einem echten PC mit Monitoren funktioniert hat. Das Plugin selbst ist durch automatische Tests mit nachgebauten Monitoren und einer nachgebauten Stream-Deck-Software abgedeckt, lief aber noch nicht an einem echten Stream Deck. Bitte melde, was dir auffällt (siehe [Fehlersuche](#fehlersuche)).

## Voraussetzungen

- Windows 10 oder neuer, Stream-Deck-Software 7.1 oder neuer
- Ein Monitor mit DDC/CI-Unterstützung, bei dem DDC/CI **eingeschaltet** ist (im Bildschirmmenü des Monitors nach „DDC/CI“ suchen)
- Für den Drehregler: ein Stream Deck + (die Aktion braucht dessen Touch-Leiste)

## Installieren

1. Lade `io.github.erufenrit0.monitor-input-switch.streamDeckPlugin` aus dem [neuesten Release](../../releases/latest) herunter.
2. Doppelklick auf die Datei. Stream Deck fragt, ob du die Installation bestätigst.
3. **Monitor Input Switch** erscheint rechts in der Aktionsliste.

## Benutzen

1. Ziehe **Eingang umschalten** (oder **Eingangs-Drehregler**) auf eine Taste (bzw. einen Regler).
2. Wähle den **Monitor**. Die Namen entsprechen denen in Windows: `DISPLAY1` ist die Anzeige, die Windows unter *Einstellungen > System > Anzeige* als „1“ führt, dazu Modellkürzel und Auflösung.
3. Wähle die Eingänge.
   - Taste: „Auf einen Eingang umschalten“ oder „Zwischen zwei Eingängen wechseln“ (A und B; ein Druck schaltet auf den Eingang, den der Monitor *gerade nicht* zeigt).
   - Drehregler: Hake die Eingänge an, durch die du drehen willst. Eingänge, die nicht in der Liste stehen, trägst du unter *Weitere Werte* ein.

### Welcher Eingangswert ist welcher?

Monitore melden ihre Eingänge als Zahlen (VESA-Norm MCCS, „VCP-Code 0x60“). Die Liste nutzt die Normwerte:

| Wert | Eingang | Wert | Eingang |
|---|---|---|---|
| 15 | DisplayPort 1 | 3 | DVI 1 |
| 16 | DisplayPort 2 | 4 | DVI 2 |
| 17 | HDMI 1 | 1 | VGA 1 |
| 18 | HDMI 2 | 2 | VGA 2 |
| 27 | USB-C (häufig, aber nicht Teil der Grundnorm) | | |

Hersteller halten sich nicht immer an die Tabelle, etwa bei der Nummerierung mehrerer HDMI-Anschlüsse oder bei USB-C. Funktioniert ein Eingang nicht: Starte die Diagnose (unten), während der Monitor genau diesen Eingang zeigt, lies den Wert unter „current input“ ab und trage ihn als *Weiteren Wert* ein.

## Grenzen, die du kennen solltest

- **Ein Monitor wird nur aufgelistet, solange Windows ihn sieht.** Je nach Modell verschwindet ein Monitor aus der Liste dieses PCs, sobald er einen anderen Eingang zeigt. Dann kannst du ihn von demselben PC aus nicht *zurück*schalten. Nutze das Plugin auch auf dem PC, der zurückschalten soll, oder die Taste am Monitor.
- Manche Monitore antworten langsam oder ignorieren DDC/CI-Befehle kurzzeitig. Das Plugin versucht es mehrmals, bevor es einen Fehler meldet (die Taste zeigt eine Warnung, der Regler „Fehlgeschlagen“).
- Docks, Adapter und manche KVM-Umschalter blockieren DDC/CI.
- Nur Windows. Auf anderen Systemen tut das Plugin nichts.

## Fehlersuche

Führe dies einmal in einem Eingabefenster im Quellcode-Ordner des Plugins aus (Node.js 22 oder neuer nötig):

```
npm install
npm run diagnose
```

Es listet die Monitore, die Windows findet, mit ihrer Kennung und dem aktuellen Eingang, ganz ohne Stream Deck. Einen Monitor von der Kommandozeile umschalten:

```
node scripts/diagnose.mjs --set <Monitor-Kennung> <Wert>
```

Das Plugin schreibt eine Protokolldatei in den Plugin-Ordner von Stream Deck (`%APPDATA%\Elgato\StreamDeck\Plugins\io.github.erufenrit0.monitor-input-switch.sdPlugin\logs`). Wenn du ein Issue anlegst, hänge bitte die Ausgabe der Diagnose, dein Monitormodell und das Protokoll an.

## Selbst bauen

```
npm install
npm run build     # erzeugt dist/io.github.erufenrit0.monitor-input-switch.streamDeckPlugin
npm test          # Einheitentests, Test mit nachgebauter Stream-Deck-Software, Test des Einstellungsfensters (braucht Playwright, sonst übersprungen)
npm run icons     # erzeugt die PNG-Icons aus icon-source/ neu
```

So ist es aufgebaut: `src/ddc/windows-api.js` ist die einzige Datei, die Windows (user32.dll und dxva2.dll) über [koffi](https://koffi.dev/) aufruft. `src/ddc/windows.js` enthält die Logik darüber und wird mit einem nachgebauten Windows getestet. Die Aktionen stehen in `src/key-action.js` und `src/dial-action.js`, die Einstellungsfenster in `io.github.erufenrit0.monitor-input-switch.sdPlugin/ui/`. Die Texte stehen in `en.json` und `de.json` (je Sprache eine Datei, gemeinsam genutzt von Plugin und Einstellungsfenster).

## Helligkeit

Dieses Plugin schaltet nur Eingänge um. Für die Helligkeit probiere [Display Brightness Control](https://github.com/Raphiiko/streamdeck-display-brightness) von Raphiiko (MIT-Lizenz).

## Lizenz und Quellen

MIT, siehe [LICENSE](LICENSE). Icons: [Tabler Icons](https://tabler.io/icons) (MIT, siehe `icon-source/`). Windows-Zugriff über [koffi](https://koffi.dev/) (MIT). Stream Deck ist eine Marke von Corsair / Elgato; dieses Projekt steht in keiner Verbindung zu ihnen.
