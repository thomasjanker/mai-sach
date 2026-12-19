# Mai-Sach

Landwirtschaftssimulator im Browser auf Basis der echten Karte der Gemeinde Maisach bei München (OpenStreetMap).
Du pachtest Felder rund um deinen Hof, säst und erntest mit eigenen Maschinen und baust deinen Betrieb aus.

![Mai-Sach: Hof mit Traktor beim Säen, Anbauplan im Auswahlfeld](docs/screenshot.jpg)

## Spielprinzip

- **Felder pachten:** Im Rathaus findest du über 1000 echte Grundstücke der Gemeinde: Acker (ocker), Wiese (hellgrün) und Wald (dunkelgrün). Jede Pacht läuft zwei Jahre und lässt sich verlängern.
- **Säen und ernten:** Saatgut kaufen, zur Aussaatzeit säen, bis zur Erntereife warten und rechtzeitig ernten. Überreife Frucht bringt weniger Ertrag. Wiesen werden gemäht, Wald wird abgeholzt.
- **Maschinen:** Kleine und große Traktoren mit Sämaschine, Mähdrescher, Traktoren mit Mähwerk und Forst-Harvester. Sie fahren über das echte Straßennetz zum Feld und arbeiten es Spur für Spur ab.
- **Automatik:** Ordne einem Feld dauerhaft Maschinen zu. Sie fahren von selbst los, sobald gesät, geerntet, gemäht oder abgeholzt werden kann. Für Äcker legst du in einem Kuchendiagramm nach Monaten fest, was gesät wird (Fruchtwechsel). Ein geplanter Monat belegt das Feld gleich bis zur Ernte.
- **Fuhrpark:** Übersicht aller Maschinen mit Status, Tankstand und zugeordneten Feldern.
- **Tanken:** Jede Maschine hat einen Tank. Ist er leer, fährt sie selbst zur nächsten der drei Tankstellen in Maisach, tankt und arbeitet an der gleichen Stelle weiter.
- **Geld:** Start mit 30.000 €, Dispo bis 20.000 €. Maschinen verkaufst du zum halben Preis.
- **Zeit:** 1 Spieltag = 10 Sekunden bei 1×. Geschwindigkeiten 1×, 2×, 4× und 10×, Pause mit der Leertaste.
- Der Spielstand liegt im `localStorage` des Browsers. Beim Start wählst du zwischen Weiterspielen und neuem Spiel. Eine Anleitung gibt es auf dem Startbildschirm und im Spiel (`?`).

## Steuerung

| Aktion | Bedienung |
| --- | --- |
| Karte verschieben | Ziehen mit linker Maustaste, Pfeiltasten oder W A S D |
| Zoomen | Mausrad, `+` / `−` oder die Knöpfe unten links |
| Maschine einsetzen | Maschine anklicken, dann ein eigenes Feld anklicken |
| Automatik, Anbauplan | Eigenes Feld anklicken, rechts im Auswahlfeld |
| Pause | Leertaste |
| Fenster, Auswahl schließen | Esc |

## Entwicklung

Phaser 4, TypeScript und Vite. Alles läuft statisch im Browser, es gibt kein Backend.

```
npm install
npm run dev          # Entwicklung (http://localhost:5173)
npm run build        # Typprüfung und statisches Bundle in dist/
npm run typecheck    # nur Typprüfung
npm test             # Spielkern-Tests (Vitest)
npm run map:build    # Karte neu aus OSM erzeugen (public/map/maisach.json); --offline nutzt den Cache
npm run audio:fetch  # CC0-Audio laden (public/audio/)
```

Voraussetzung ist Node.js 22 oder neuer.

### Aufbau

```
src/core/      Spielkern ohne Browserbezug: Zeit, Felder, Simulation, Automatik, Anbauplan, Tank, Speichern
src/config/    alle Spielwerte (Preise, Maschinen, Früchte, Verbrauch) in balance.ts
src/render/    Kartenzeichnung (Kacheln, rough.js), Maschinen-Sprites, Feld-Overlays
src/scenes/    Phaser-Szene: Kamera, Eingabe, Sprites
src/ui/        DOM-Oberfläche: Fenster, Auswahlfeld, Kuchendiagramm, Startbildschirm, Anleitung
scripts/       Kartenbau aus OSM-Daten, Audio-Download
public/map/    fertig gebaute Karte (Felder, Straßengraph, Tankstellen)
```

Die Karte wird einmalig aus OpenStreetMap-Daten gebaut und ist eingecheckt. Der Rohdatencache `data/osm-raw/` ist nicht im Repository. `npm run map:build` lädt ihn bei Bedarf neu über die Overpass-API.

## Quellen und Lizenz

- Kartendaten © OpenStreetMap-Mitwirkende (ODbL). Straßennamen, Grundstücksformen und Tankstellen stammen aus OpenStreetMap.
- Audio (alle CC0): Quellen in `public/audio/CREDITS.txt`.
- Schrift: Patrick Hand (OFL).
- Lizenz des Codes: GPL-3.0, siehe `LICENSE`.
