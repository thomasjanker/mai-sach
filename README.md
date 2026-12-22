# Maisacher Leben

Mehrspieler-Landwirtschaftssimulator im Browser auf Basis der echten Karte der Gemeinde Maisach bei München (OpenStreetMap).
Bis zu zehn Spieler pachten Felder rund um ihren Hof, säen und ernten mit eigenen Maschinen und bauen ihren Betrieb aus, jeder an seinem Computer in derselben Welt.

![Maisacher Leben: Sämaschine auf einem Acker, Maschinenauswahl mit Auslastung und Anbauplan im Auswahlfeld](docs/screenshot.jpg)

![Traktor mit Anhänger bringt Mais zur Biogasanlage, Maschinenpanel mit Auslastung](docs/screenshot-lieferung.jpg)

![Fuhrpark mit Auslastung jeder Maschine](docs/screenshot-fuhrpark.jpg)

![Energieverwaltung: Solarfeld mit Stromverteilung und Fenster Strom](docs/screenshot-energie.jpg)

![Mehrspieler: Fenster Auswertung mit dem Vergleich aller Spieler, am unteren Rand rot das Feld eines Mitspielers](docs/screenshot-mehrspieler.jpg)

## Spielprinzip

- **Hof wählen:** Beim Beitritt gibst du deinen Namen ein und suchst dir einen freien von 18 Höfen aus, je Dorf und Weiler einer, mit Liste und Übersichtskarte (vergebene Höfe sind gesperrt). Jeder Hof hat zwei Startäcker in der Nähe.
- **Warteraum:** Danach listet ein Startbildschirm live alle, die mitspielen wollen. Die Runde beginnt, sobald alle auf „Start“ gedrückt haben; während einer laufenden Runde kann niemand neu dazukommen.
- **Felder pachten:** Im Rathaus (Knopf in der Bauernhofverwaltung oder Symbol auf der Karte in Maisach) findest du rund 450 große Felder der Gemeinde: Acker (ocker), Wiese (hellgrün) und Wald (dunkelgrün). Ein Feld endet an Straßen, Gewässern und Bahn oder dort, wo eine andere Art beginnt; benachbarte Flurstücke gleicher Art sind zusammengefasst, nur Feldwege trennen nicht. Die Pacht läuft unbefristet, die Jahrespacht wird jährlich abgebucht. Gekündigt wird zum Ende des Pachtjahres.
- **Säen und ernten:** Saatgut kaufen, zur Aussaatzeit säen, bis zur Erntereife warten und rechtzeitig ernten. Überreife Frucht bringt weniger Ertrag. Wiesen werden gemäht, Wald wird abgeholzt.
- **Maschinen:** Kleine und große Traktoren mit Sämaschine, Mähdrescher, Traktoren mit Mähwerk, Forst-Harvester und der Traktor mit Anhänger. Sie fahren über das echte Straßennetz zum Feld und arbeiten es Spur für Spur ab. Fahren und Arbeiten kosten nichts, Geld geht nur beim Tanken weg.
- **Automatik:** Ordne einem Feld dauerhaft Maschinen zu. Sie fahren von selbst los, sobald gesät, geerntet, gemäht oder abgeholzt werden kann. Für Äcker legst du in einem Kuchendiagramm nach Monaten fest, was gesät wird (Fruchtwechsel). Ein geplanter Monat belegt das Feld gleich bis zur Ernte. Optional gilt der Plan über drei Jahre (Fruchtfolge), jedes Jahr mit eigenem Anbau, reihum wiederholt.
- **Lager und Abnehmer:** Mais, Gras, Gerste und Weizen bringen beim Ernten und Mähen kein Geld, sie kommen ins Lager am Hof. Bezahlt wird erst beim Abnehmer, zu festen Preisen je Tonne: Mais (200 €) und Gras (150 €) an einer Biogasanlage (dazu gibt es Dünger zum Mitnehmen, begrenzt je Anlieferung), Gerste (240 €) in der Brauerei Maisach, Weizen (260 €) in einer Bäckerei. Raps (450 € je t) und Holz (60 € je fm) werden gleich beim Ernten verkauft. Ein Traktor mit Anhänger (einer gratis zum Start) fährt die Ware mit dem größten Vorrat, sobald genug im Lager liegt. Welche Abnehmer er beliefert, stellst du ein, bei mehreren einer Art fährt er abwechselnd.
- **Eigene Betriebe:** Biogasanlagen (60.000 €), Bäckereien (80.000 €), die Brauerei (250.000 €, Kühllaster inklusive) und Gaststätten (40.000 €) lassen sich kaufen, im Rathaus unter „Betriebe“ oder auf der Karte. Im eigenen Betrieb bringt die Lieferung kein Geld, sondern wird verarbeitet; Geld gibt es erst, wenn das Produkt verkauft ist. Gehört ein Betrieb einem Mitspieler, bezahlt er deine Lieferung; die Annahme kann er abschalten. An Betrieben ohne Besitzer zahlt die Gemeinde.

  | Kette | Verarbeitung | Verkauf |
  | --- | --- | --- |
  | Mais, Gras → Biogasanlage | 1 t Mais → 1.000 kWh, 1 t Gras → 600 kWh, je t 0,5 t Dünger | Strom ins Stromlager |
  | Weizen → Bäckerei → Gaststätte | 1 t Weizen → 1,3 t Brot (120 kWh) | Gaststätte 400 €/t, Gäste der eigenen 800 €/t (bis 0,3 t je Tag) |
  | Gerste → Brauerei → Gaststätte | 1 t Gerste → 3 t Bier (200 kWh) | Gaststätte 450 €/t, Gäste der eigenen 900 €/t (bis 0,4 t je Tag) |

  Brot und Bier holt der Kühllaster von selbst im eigenen Betrieb ab und bringt sie zu den Gaststätten.
- **Menüs:** Links oben liegen Symbole für Bauernhofverwaltung, Energieverwaltung, Statistik, Auswertung und Postfach, unten links eines für die kleine Karte. Bauernhof-, Energie- und Kartenmenü klappen erst beim Klick auf.
- **Energie:** Eigene Bäckereien und die eigene Brauerei brauchen Strom. Solarfelder und ein Windkraftwerk stehen an echten Standorten der Gemeinde (OpenStreetMap) und sind kaufbar, sehr teuer ist der Wind; zum Start gehört dir keines. Am Kraftwerk stellst du ein, wer wie viel Strom bekommt, auch Betriebe von Mitspielern (20 ct je kWh); der Rest geht ins Stromlager (erweiterbar, mit Verlust). Fehlender Strom kommt zu 30 ct je kWh aus dem Netz, Überschuss wird für 8 ct eingespeist.
- **Düngen:** Dünger aus dem Lager bringt den Ertrag eines wachsenden Ackers um 25 % nach oben. Der zugeordnete Traktor mit Anhänger düngt von selbst.
- **Übersichten:** Die Feldübersicht zeigt alle gepachteten Felder mit Zustand und ob sie per Automatik laufen. Der Fuhrpark listet alle Maschinen mit Status, Tankstand, Ladung und zugeordneten Feldern; „Details“ springt zur Maschine auf der Karte. Das Lager zeigt Ernten und Dünger am Hof und die Vorräte in deinen Betrieben.
- **Saatgut:** Der Vorrat steht in der Bauernhofverwaltung. Der Knopf „Saatgut“ und das Scheunen-Symbol blinken, wenn laut Anbauplan ein Feld bestellt werden soll und das Saatgut nicht reicht.
- **Tanken:** Jede Maschine hat einen Tank. Ist er leer, fährt sie selbst zur nächsten der drei Tankstellen in Maisach, tankt (1,80 € je Liter) und arbeitet an der gleichen Stelle weiter.
- **Geld:** Start mit 30.000 €, Dispo bis 20.000 €. Maschinen verkaufst du zum halben Preis. Das Fenster „Statistik“ zeigt Einnahmen (je Ware, Gäste, Strom) und Ausgaben (Pacht, Saatgut, Kraftstoff, Maschinen, Betriebe, Strom) je Spieljahr.
- **Mehrspieler:** Bis zu 10 Spieler spielen an getrennten Computern in derselben Welt, alles wird live abgeglichen. Angemeldet wird nur mit einem Namen; der Browser merkt sich den Spieler. Jedes Feld, jeder Betrieb und jedes Kraftwerk gehört immer nur einem Spieler. Maschinen der Mitspieler erscheinen halbtransparent, deren Felder rot. Das Fenster „Auswertung“ vergleicht alle nach Vermögen (Geld plus Verkaufswert von Maschinen, Kraftwerken und Betrieben sowie Wert der Lager und des Saatguts), die Kopfzeile nennt den besten Konkurrenten.
- **Runde beenden:** Jeder Spieler kann in den Einstellungen mit „Spiel für alle beenden“ (zweifach bestätigt) die Runde beenden. Alle sehen, wer das war, und die Schlusswertung; danach beginnt eine neue Runde im Warteraum.
- **Zeit:** Feste Geschwindigkeit 4× (1 Spieltag = 2,5 Sekunden), keine Pause. Ist kein Spieler verbunden, steht die Welt still.
- **Ausscheiden:** Wer 30 Minuten getrennt ist, scheidet aus: Hof, Felder, Betriebe und Kraftwerke werden frei, und wer zurückkommt, fängt neu an. Wer nur kurz getrennt ist, setzt nach dem Wiederverbinden im eigenen Hof fort. „Spiel verlassen“ in den Einstellungen gibt alles sofort frei. Eine Anleitung gibt es auf dem Startbildschirm und im Spiel (`?`).

## Steuerung

| Aktion | Bedienung |
| --- | --- |
| Karte verschieben | Ziehen mit linker Maustaste, Pfeiltasten oder W A S D |
| Zoomen | Mausrad, `+` / `−` oder die Knöpfe an der kleinen Karte |
| Kleine Karte | Karten-Symbol unten links |
| Maschine einem Feld zuordnen | Maschine anklicken, dann ein eigenes Feld anklicken, „Dauerhaft zuordnen“ |
| Betrieb ansehen oder kaufen | Biogasanlage, Brauerei, Bäckerei oder Gaststätte auf der Karte anklicken |
| Strom verteilen, Kraftwerk kaufen | Solarfeld oder Windkraftwerk auf der Karte anklicken |
| Automatik, Anbauplan, Kündigung | Eigenes Feld anklicken, rechts im Auswahlfeld |
| Lieferziele des Anhängers | Traktor anklicken, rechts die Anlagen abhaken (mehrere: abwechselnd) |
| Spieler vergleichen | Pokal-Symbol („Auswertung“) links |
| Fenster, Auswahl schließen | Esc |

## Entwicklung

Phaser 4, TypeScript und Vite im Browser, dazu ein Node-Server (`ws`). Der Server ist maßgeblich: Er rechnet die Simulation aller Spieler, prüft jede Aktion, speichert die Welt alle 30 Sekunden und beim Beenden in `data/server/world.json` und schickt jedem Client viermal pro Sekunde dessen Spielstand und die Mitspieler. Der Browser zeigt an und schickt Aktionen. `src/core/` läuft auf beiden Seiten.

```
npm install
npm run dev          # Entwicklung (http://localhost:5173)
npm run build        # Typprüfung und statisches Bundle in dist/
npm run typecheck    # nur Typprüfung
npm test             # Spielkern-Tests (Vitest)
npm run map:build    # Karte neu aus OSM erzeugen (public/map/maisach.json); --offline nutzt den Cache
npm run audio:fetch  # CC0-Audio laden (public/audio/)
npm run build && npm run server   # Server auf Port 8080 (liefert dist/ aus; Umgebung PORT, DATA_DIR, SPEED – z. B. SPEED=40 zum Testen)
npm run dev:server   # Server mit Neustart bei Änderungen; zusammen mit npm run dev (Vite leitet /ws an Port 8080 weiter)
npm run deploy       # bauen und auf die VM ausrollen (deploy/deploy.sh, Dienst maisacher-leben, Port 8080)
```

Voraussetzung ist Node.js 22 oder neuer. Zum Entwickeln laufen `npm run dev` und `npm run dev:server` nebeneinander; der Browser öffnet `http://localhost:5173`. Mehrere Spieler testest du mit Tabs unter verschiedenen Adressen (`127.0.0.1` und `localhost`), weil sie ihre Anmeldung im `localStorage` getrennt halten.

### Ausrollen

`npm run deploy` baut das Spiel und überträgt Node, Programm und `node_modules` per SSH auf die VM (Standard `root@192.168.11.10`, Schlüssel `~/.ssh/id_omp`; `DEPLOY_HOST`, `SSH_KEY`, `NODE_DIR` überschreiben das). Dort läuft der systemd-Dienst `maisacher-leben` unter dem Benutzer `maisach` auf Port 8080, ohne HTTPS (`http://192.168.11.10:8080/`). Die Spielwelt liegt in `/var/lib/maisacher-leben/world.json`; Ausrollen ersetzt nur Programmdateien, nicht die Welt. Der Port steht in `deploy/maisacher-leben.service`.

### Aufbau

```
src/core/      Spielkern ohne Browserbezug: Zeit, Felder, Simulation, Automatik, Anbauplan, Tank, Lager und Transport, Betriebe, Energie, Vermögen
src/net/       Protokoll, Verbindung zum Server, Browser-Einstellungen
server/        Mehrspieler-Server: Welt, Spieler, Speichern (data/server/world.json), statische Dateien
deploy/        systemd-Dienst und Ausroll-Skript
src/config/    alle Spielwerte (Preise, Maschinen, Früchte, Verbrauch) in balance.ts
src/render/    Kartenzeichnung (Kacheln, rough.js), Maschinen-Sprites, Feld-Overlays
src/scenes/    Phaser-Szene: Kamera, Eingabe, Sprites
src/ui/        DOM-Oberfläche: Fenster, Auswahlfeld, Kuchendiagramm, Startbildschirm, Anleitung
scripts/       Kartenbau aus OSM-Daten, Audio-Download
public/map/    fertig gebaute Karte (Felder, Straßengraph, Tankstellen, Biogasanlagen, Brauerei, Bäckereien, Gaststätten, Rathaus)
public/img/    Wappen der Gemeinde Maisach
public/audio/  Musik und Geräusche
docs/          Screenshots für dieses README
```

Die Karte wird einmalig aus OpenStreetMap-Daten gebaut und ist eingecheckt. Benachbarte Flächen gleicher Art fasst `scripts/merge-fields.ts` zu größeren Feldern zusammen (höchstens 30 ha). Die Biogasanlagen fehlen in OSM, ebenso die Bäckereien im Datenabruf der Karte; ihre Standorte (und die der Brauerei) stehen fest im Kartenskript (`scripts/build-map.ts`). Der Rohdatencache `data/osm-raw/` ist nicht im Repository. `npm run map:build` lädt ihn bei Bedarf neu über die Overpass-API.

## Quellen und Lizenz

- Kartendaten © OpenStreetMap-Mitwirkende (ODbL). Straßennamen, Grundstücksformen und Tankstellen stammen aus OpenStreetMap.
- Audio (alle CC0): Quellen in `public/audio/CREDITS.txt`.
- Standorte der Biogasanlagen: Marktstammdatenregister der Bundesnetzagentur, Datenlizenz Deutschland – Namensnennung – Version 2.0.
- Standorte von Brauerei, Bäckereien, Gaststätten und Kraftwerken: OpenStreetMap-Mitwirkende (ODbL). Das Marktstammdatenregister veröffentlicht keine Koordinaten von Solarparks; die Leistungen sind Schätzungen aus der Fläche und für das Spiel verkleinert.
- Wappen der Gemeinde Maisach: [DEU Maisach COA.svg](https://commons.wikimedia.org/wiki/File:DEU_Maisach_COA.svg) von Gliwi, Wikimedia Commons (gemeinfrei). Maisacher Leben ist ein inoffizielles Fanprojekt und nicht von der Gemeinde herausgegeben.
- Schrift: Patrick Hand (OFL).
- Autor: Fabian Janker.
- Lizenz des Codes: GPL-3.0, siehe `LICENSE`.
