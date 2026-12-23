# Maisacher Leben

Landwirtschaftssimulator im Browser auf Basis der echten Karte der Gemeinde Maisach bei München (OpenStreetMap), allein oder zu mehreren.
Du pachtest Felder rund um deinen Hof, säst und erntest mit eigenen Maschinen und baust deinen Betrieb aus, im Mehrspieler mit bis zu zehn Spielern, jeder an seinem Computer in derselben Welt.

![Maisacher Leben: Acker mit Kartoffeln, im Auswahlfeld Fruchtwahl und zugeordnete Maschinen mit Auslastung](docs/screenshot.jpg)

![Lieferwagen bringt Mais zur Biogasanlage, Maschinenpanel mit Auslastung](docs/screenshot-lieferung.jpg)

![Fuhrpark mit Auslastung jeder Maschine](docs/screenshot-fuhrpark.jpg)

![Energieverwaltung: Solarfeld und Fenster Strom](docs/screenshot-energie.jpg)

![Mehrspieler: Fenster Auswertung mit dem Vergleich aller Spieler, am unteren Rand rot das Feld eines Mitspielers](docs/screenshot-mehrspieler.jpg)

## Spielprinzip

- **Hof wählen:** Beim Beitritt gibst du deinen Namen ein und suchst dir einen freien von 18 Höfen aus, je Dorf und Weiler einer, auf dem Platz eines echten Bauernhofs, mit Liste und Übersichtskarte (vergebene Höfe sind gesperrt). Jeder Hof hat zwei Startäcker in der Nähe.
- **Warteraum:** Danach listet ein Startbildschirm live alle, die mitspielen wollen. Die Runde beginnt, sobald alle auf „Start“ gedrückt haben; wer andere länger als 5 Minuten darauf warten lässt, verliert seinen Platz. Während einer laufenden Runde kann niemand neu dazukommen.
- **Felder pachten:** Im Rathaus (Knopf in der Verwaltung oder Symbol auf der Karte in Maisach) findest du rund 450 große Felder der Gemeinde, nach Entfernung zu deinem Hof sortiert: Acker (ocker), Wiese (hellgrün) und Wald (dunkelgrün). Ein Feld endet an Straßen, Gewässern und Bahn oder dort, wo eine andere Art beginnt; benachbarte Flurstücke gleicher Art sind zusammengefasst, nur Feldwege trennen nicht. Die Pacht läuft unbefristet, die Jahrespacht wird jährlich abgebucht. Gekündigt wird zum Ende des Pachtjahres.
- **Säen und ernten:** Saatgut kaufen, zur Aussaatzeit säen, bis zur Erntereife warten und rechtzeitig ernten. Überreife Frucht bringt weniger Ertrag. Wiesen werden gemäht, Wald wird abgeholzt; der Harvester bringt das Holz direkt aus dem Wald zu einem Holzbetrieb.
- **Maschinen:** Traktor mit Sämaschine, Mähdrescher, Kartoffelroder, Maishäcksler, Traktor mit Mähwerk, Forst-Harvester und Lieferwagen, jeweils in einer Größe, zu kaufen im Maschinenhandel, der auch zeigt, wie viele du von jeder Maschine besitzt. Sie fahren über das echte Straßennetz zum Feld und arbeiten es Spur für Spur ab. Kartoffeln erntet der Kartoffelroder, Mais der Maishäcksler, alles andere der Mähdrescher. Fahren und Arbeiten kosten nichts, Geld geht nur beim Tanken weg.
- **Automatik:** Ordne einem Feld dauerhaft Maschinen zu. Sie fahren von selbst los, sobald gesät, geerntet, gemäht oder abgeholzt werden kann. Für jeden Acker wählst du die Frucht, die dort jedes Jahr in ihrer Aussaatzeit gesät wird. Anbauen kannst du nur, was du ernten kannst (Kartoffeln brauchen den Kartoffelroder, Mais den Maishäcksler). Ein Acker trägt eine Frucht im Jahr; verschiedene Äcker können gleichzeitig verschiedene Früchte tragen.
- **Lager und Abnehmer:** Mais, Heu, Gerste, Weizen, Raps und Kartoffeln bringen beim Ernten und Mähen kein Geld, sie kommen ins Lager am Hof; Heu trocknet vorher drei Tage auf der Wiese. Bezahlt wird erst beim Abnehmer, zu festen Preisen je Tonne: Mais (200 €) an einer Biogasanlage, Heu (200 €) bei einem Pferdehof, Gerste (240 €) in der Brauerei Maisach, Weizen (260 €) in einer Bäckerei, Raps (450 €) bei einem Viehzuchtbetrieb, Kartoffeln (130 €) bei einem Gemüsehof oder Supermarkt, Holz (75 €) bei einem Holzbetrieb. Jeder Lieferwagen gehört fest zum Hof (er fährt die Ernten) oder zu einem Betrieb (er fährt dessen Produkte). Einer steht gratis am Hof, er fasst 12 t und fährt die Ware mit dem größten Vorrat, sobald genug im Lager liegt. Wohin er liefert, bestimmt deine Verteilung.
- **Verteilung:** Je Ware legst du in Prozent fest, wohin sie geht: je gekauftem Betrieb (eigene und fremde) eine Zeile und eine für die Gemeinde (alle unverkauften, reihum). Sie gilt für alle deine Fahrzeuge und wird nie automatisch geändert; nach jedem Kauf, auch durch Mitspieler, öffnet sie sich zum Anpassen. Nimmt ein Ziel nichts an, geht die Ladung an die anderen. Sind deine eigenen Ziele voll, geht der Rest an die Gemeinde.
- **Eigene Betriebe:** Biogasanlagen (40.000 €), Pferdehöfe (40.000 €), Bäckereien (150.000 €, Lieferwagen inklusive), die Brauerei (250.000 €, Lieferwagen inklusive), Viehzuchtbetriebe (150.000 €, Lieferwagen inklusive), Metzger (60.000 €), Gaststätten (40.000 €), Holzbetriebe (60.000 €), Gemüsehöfe (90.000 €, Kartoffelroder inklusive), Obsthöfe (120.000 €, Lieferwagen inklusive), der Getränkemarkt Orterer (40.000 €) und die fünf Supermärkte der Gemeinde (je 500.000 €) lassen sich kaufen, im Rathaus unter „Betriebe“ oder auf der Karte. Kaufen kannst du nur, was du selbst beliefern kannst, mit mindestens einer seiner Waren: eine Biogasanlage mit Maishäcksler, einen Pferdehof mit Traktor mit Mähwerk, einen Holzbetrieb mit Forst-Harvester, einen Metzger mit eigener Viehzucht, den Getränkemarkt mit eigenem Obsthof, eine Gaststätte mit eigener Bäckerei, der Brauerei oder einem Obsthof, einen Supermarkt mit einer seiner fünf Waren; beim Gemüsehof ist der Kartoffelroder dabei. Im eigenen Betrieb bringt die Lieferung kein Geld, sondern wird verarbeitet; Geld gibt es erst, wenn das Produkt verkauft ist. Gehört ein Betrieb einem Mitspieler, bezahlt er deine Lieferung; die Annahme kann er abschalten, und reicht sein Guthaben nicht, nimmt der Betrieb nichts an. An Betrieben ohne Besitzer zahlt die Gemeinde.

  | Kette | Verarbeitung | Verkauf |
  | --- | --- | --- |
  | Mais → Biogasanlage | 1 t Mais → 1.000 kWh Biogas | Gasnetz, 30 ct je kWh |
  | Heu → Gut Gernlinden, Walleshauser, Reitstall Maisach, Reitstall Reil, Reitschule Lederer | bis 0,1 t je Tag aus dem Vorrat (Lager 30 t) | Reitstunden, 500 € je t verfüttertem Heu |
  | Weizen → Bäckerei → Gaststätte, Supermarkt | 1 t Weizen → 1,3 t Brot | 400 €/t, Gäste der eigenen Gaststätte 800 €/t (bis 0,08 t je Tag) |
  | Gerste → Brauerei → Gaststätte, Supermarkt | 1 t Gerste → 3 t Bier | 300 €/t, Gäste der eigenen Gaststätte 600 €/t (bis 0,1 t je Tag) |
  | Holz → Holzwerk Walch, Holzhandlung Göttler | 1 t Holz → 0,9 t Brennholz | Kunden vor Ort, 125 €/t, gleich bei der Lieferung |
  | Holz → Schreinerei Schedlbauer, Holzwerk Maedler | 1 t Holz → 0,25 t Möbel | Kunden vor Ort, 450 €/t, gleich bei der Lieferung |
  | Kartoffeln → Bichis Hofladen, Schlammerlhof | bis 0,4 t je Tag aus dem Vorrat (Lager 40 t) | Hofladen, 260 €/t |
  | Obsthof → Gaststätte, Getränkemarkt, Supermarkt | Apfelfeld Frauenberg September bis November 0,22 t Fruchtsaft je Tag, Kirschgarten Rottbach Juni und Juli 0,32 t, Blaubeergarten Rottbach Juli und August 0,34 t | 3.200 €/t, ab Hof 2.000 €/t, Gäste der eigenen Gaststätte 5.500 €/t (bis 0,02 t je Tag), Kunden im eigenen Getränkemarkt 4.500 €/t (bis 0,05 t je Tag) |
  | Raps → Viehzucht → Supermarkt, Metzger | 1 t Raps → 1 t Milch und 0,08 t Fleisch | Milch 500 €/t, Fleisch 3.000 €/t, Kunden in der eigenen Metzgerei 6.000 €/t (bis 0,04 t je Tag) |
  | Eigener Supermarkt (Edeka, Rewe, Aldi Süd, Lidl, Netto City) | je Tag bis 0,03 t Fruchtsaft, 0,6 t Kartoffeln, 0,2 t Brot, 0,25 t Bier, 0,3 t Milch (Lager 15 t je Ware) | 4.500, 280, 750, 550 und 1.000 €/t |

  Brot, Bier, Fruchtsaft, Milch und Fleisch holt der Lieferwagen des Betriebs ab.
- **Menüs:** Links oben liegen Symbole für Verwaltung (Rathaus, Verteilung), Bauernhofverwaltung, Energieverwaltung, Statistik, Auswertung und Postfach, unten links eines für die kleine Karte. Verwaltungs-, Bauernhof-, Energie- und Kartenmenü klappen erst beim Klick auf.
- **Energie:** Solarfelder und ein Windkraftwerk stehen an echten Standorten der Gemeinde (OpenStreetMap) und sind kaufbar (Energieverwaltung, Rathaus oder Karte), Solar liefert im Sommer, Wind im Winter; zum Start gehört dir keines. Ihr Strom wird jeden Tag an den Netzbetreiber verkauft (30 ct je kWh). Bäckereien, Brauerei und Biogasanlagen brauchen keinen Strom.
- **Übersichten:** Die Feldübersicht zeigt alle gepachteten Felder mit Zustand und ob sie per Automatik laufen. Der Fuhrpark listet alle Maschinen mit Status, Tankstand, Ladung und zugeordneten Feldern; „Details“ springt zur Maschine auf der Karte. Das Lager zeigt die Ernten am Hof und die Vorräte in deinen Betrieben.
- **Saatgut:** Kaufen kannst du es nur für Früchte, die du auch ernten kannst (Kartoffeln: Kartoffelroder, Mais: Maishäcksler). Der Vorrat steht in der Bauernhofverwaltung. Der Knopf „Saatgut“ und das Scheunen-Symbol blinken, wenn ein Feld bestellt werden soll und das Saatgut nicht reicht.
- **Tanken:** Jede Maschine hat einen Tank. Ist er leer, fährt sie selbst zu einer der drei Tankstellen in Maisach, tankt (1,80 € je Liter) und arbeitet an der gleichen Stelle weiter. In der Verteilung legst du fest, ob das die nächste oder immer eine bestimmte ist.
- **Tankstellen:** Jede lässt sich für 80.000 € kaufen. Der Besitzer tankt dort für 1,20 € je Liter und verdient an jedem Liter von Mitspielern und Autofahrern aus dem Ort (120 l je Tag) 60 ct.
- **Geld:** Start mit 30.000 €, Dispo bis 20.000 €. Maschinen lassen sich nicht verkaufen. Das Fenster „Statistik“ zeigt Einnahmen (je Ware, Gäste, Reitstunden, Hofladen, Fruchtsaft ab Hof, Getränkemarkt, Supermärkte, Metzgereien, Biogas, Strom, Tankstellen) und Ausgaben (Pacht, Saatgut, Kraftstoff, Maschinen, Betriebe, Kraftwerke) je Spieljahr.
- **Einzelspieler:** Auf der Startseite wählst du „Einzelspieler“ oder „Mehrspieler“. Allein spielst du ohne Ziel und ohne Ende; das Spiel rechnet ganz im Browser und speichert nur dort (ein Spielstand je Browser). Das Tempo stellst du jederzeit in der Oberleiste um: Pause, 4×, 6× oder 8×. Auch dafür braucht es einen Einladungslink; ist er geprüft, wird die Verbindung zum Server getrennt.
- **Mehrspieler:** Bis zu 10 Spieler spielen an getrennten Computern in derselben Welt, alles wird live abgeglichen. Angemeldet wird mit einem persönlichen Einladungslink und einem Namen; der Browser merkt sich beides. Ein Link ist ein Spieler: Auf einem zweiten Gerät geöffnet, spielt man dort im selben Hof weiter. Jedes Feld, jeder Betrieb, jedes Kraftwerk und jede Tankstelle gehört immer nur einem Spieler. Maschinen der Mitspieler erscheinen halbtransparent, deren Felder rot. Das Fenster „Auswertung“ vergleicht alle nach Vermögen (Geld plus halber Kaufpreis von Maschinen, Kraftwerken, Betrieben und Tankstellen sowie Wert der Lager und des Saatguts).
- **Chat:** Das Symbol unten rechts öffnet den Textchat mit allen Mitspielern, im Warteraum und im Spiel; bei neuen Nachrichten blinkt es. Auf der Startseite steht der Chat immer offen; dort kann auch mitschreiben, wer noch nicht mitspielt (ohne Namen, als „(Gast)“). Die letzten 100 Nachrichten bleiben bis zum Ende der Runde erhalten, auch nach Neuladen oder Serverneustart.
- **Runde beenden:** Jeder Spieler kann in den Einstellungen mit „Spiel für alle beenden“ (zweifach bestätigt) die Runde beenden. Alle sehen, wer das war, und die Schlusswertung; danach beginnt eine neue Runde im Warteraum.
- **Zeit im Mehrspieler:** Im Warteraum wählt ihr 4×, 6× oder 8× (1 Spieltag = 2,5, 1,7 oder 1,3 Sekunden); jeder kann das ändern, die letzte Wahl gilt. Keine Pause. Ist kein Spieler verbunden, steht die Welt still.
- **Ausscheiden:** Wer 30 Minuten getrennt ist, scheidet aus: Hof, Felder, Betriebe, Kraftwerke und Tankstellen werden frei, und wer zurückkommt, fängt neu an. Wer nur kurz getrennt ist, setzt nach dem Wiederverbinden im eigenen Hof fort. „Spiel verlassen“ in den Einstellungen gibt alles sofort frei. Eine Anleitung gibt es auf dem Startbildschirm und im Spiel (`?`).

## Steuerung

| Aktion | Bedienung |
| --- | --- |
| Karte verschieben | Ziehen mit linker Maustaste, Pfeiltasten oder W A S D |
| Zoomen | Mausrad, `+` / `−` oder die Knöpfe an der kleinen Karte; auf dem iPad mit zwei Fingern |
| Kleine Karte | Karten-Symbol unten links |
| Maschine einem Feld zuordnen | Maschine anklicken, dann ein eigenes Feld anklicken, „Dauerhaft zuordnen“ |
| Betrieb ansehen oder kaufen | Symbol des Betriebs auf der Karte anklicken |
| Kraftwerk ansehen oder kaufen | Solarfeld oder Windkraftwerk auf der Karte anklicken |
| Automatik, Fruchtwahl, Kündigung | Eigenes Feld anklicken, rechts im Auswahlfeld |
| Verteilung der Waren, Tankstelle wählen | Verwaltung → „Verteilung“ |
| Spieler vergleichen | Pokal-Symbol („Auswertung“) links |
| Chat | Sprechblasen-Symbol unten rechts; Senden mit Enter |
| Fenster, Auswahl schließen | Esc |

## Entwicklung

Phaser 4, TypeScript und Vite im Browser, dazu ein Node-Server (`ws`). Im Mehrspieler ist der Server maßgeblich: Er rechnet die Simulation aller Spieler, prüft jede Aktion, speichert die Welt alle 30 Sekunden und beim Beenden in `data/server/world.json` und schickt jedem Client viermal pro Sekunde dessen Spielstand und die Mitspieler. Der Browser zeigt an und schickt Aktionen. `src/core/` läuft auf beiden Seiten; im Einzelspieler rechnet der Browser damit allein (`src/einzel.ts`).

```
npm install
npm run dev          # Entwicklung (http://localhost:5173)
npm run build        # Typprüfung und statisches Bundle in dist/
npm run typecheck    # nur Typprüfung
npm test             # Spielkern-Tests (Vitest)
npm run map:build    # Karte neu aus OSM erzeugen (public/map/maisach.json); --offline nutzt den Cache
npm run audio:fetch  # CC0-Audio laden (public/audio/)
npm run build && npm run server   # Server auf Port 8080 (liefert dist/ aus; Umgebung PORT, DATA_DIR, NUR_MIT_EINLADUNG, STARTGELD, SPEED – z. B. SPEED=40 zum Testen; gilt als Startwert statt 4×)
npm run dev:server   # Server mit Neustart bei Änderungen; zusammen mit npm run dev (Vite leitet /ws an Port 8080 weiter)
npm run deploy:staging   # zum Testen auf die Staging-VM im Heimnetz ausrollen
npm run deploy       # auf den Server ausrollen: https://maisacher-leben.de
```

Voraussetzung ist Node.js 22 oder neuer. Zum Entwickeln laufen `npm run dev` und `npm run dev:server` nebeneinander; der Browser öffnet `http://localhost:5173`. Mehrere Spieler testest du mit Tabs unter verschiedenen Adressen (`127.0.0.1` und `localhost`), weil sie ihre Anmeldung im `localStorage` getrennt halten.

### Ausrollen

Neue Versionen gehen zuerst mit `npm run deploy:staging` auf die Staging-VM und danach mit `npm run deploy` auf den Server. Beide bekommen dasselbe Paket: `dist/`, die Karte und den Server als eine Datei (`npm run build:server`). Die Spielwelten bleiben dabei unberührt. Eine unlesbare Spielwelt legt der Server als `world.json.kaputt-…` zur Seite und beginnt neu.

**Server** (`https://maisacher-leben.de`, Debian 13): `npm run deploy` überträgt alles per SSH nach `/opt/maisacher-leben` und startet die Container (Standard `janker@maisacher-leben.de`, Port 2228, mit sudo ohne Passwort, Schlüssel `~/.ssh/id_omp`; `DEPLOY_HOST`, `SSH_PORT` und `SSH_KEY` überschreiben das). Von Hand: `ssh -p 2228 janker@maisacher-leben.de`. Einen frischen Server, der noch auf Port 22 hört, richtet `SSH_PORT=22 npm run deploy -- --einrichten` vollständig ein (`deploy/host/einrichten.sh`).

- **Container** (`deploy/compose.yaml`): das Spiel ohne eigenen Zugang zum Internet, Traefik als Reverse Proxy mit Zertifikaten von Let's Encrypt (`deploy/traefik/`) und CrowdSec. Spielwelt: `data/world.json`, Einladungen: `data/einladungen.txt`.
- **Einladungen** (auf dem Server): `einladung NAME` legt eine an und gibt den Link zum Verschicken aus, `einladung` zeigt die Liste. Ändern und löschen mit `sudo nano /opt/maisacher-leben/data/einladungen.txt` (je Zeile Link und Name); der laufende Server liest die Datei selbst neu, eine gelöschte Zeile sperrt binnen einer Minute. Der Name steht vorausgefüllt im Namensfeld. Wer seinen Link weitergibt, teilt seinen Hof.
- **Firewall** (`deploy/host/firewall.nft`): offen sind nur SSH, Port 80 (Zertifikatsprüfung und Umleitung auf HTTPS) und 443. Port 443 ist nur aus den Ländern in `/etc/maisacher/laender.conf` erreichbar; nach einer Änderung `sudo maisacher-laender` aufrufen. Port 80 muss für alle Länder offen bleiben, sonst kann Let's Encrypt das Zertifikat nicht verlängern. Die Netze der Länder frischt ein Timer täglich auf (Quelle: ipdeny.com).
- **CrowdSec** liest das SSH-Protokoll und die Zugriffe auf Traefik und sperrt Angreifer in der Firewall. Sperren ansehen: `sudo docker compose exec crowdsec cscli decisions list`, aufheben: `… cscli decisions delete --ip ADRESSE` (jeweils in `/opt/maisacher-leben`).
- **Updates:** Debian, Docker und die CrowdSec-Sperre täglich über `unattended-upgrades`, die Images jeden Montag um 4:30 Uhr. Neue Kernel wirken erst nach einem Neustart.

**Staging** (VM im Heimnetz, `http://192.168.11.10:8080`): systemd-Dienst statt Docker, Dateien in `deploy/staging/`. Spielwelt: `/var/lib/maisacher-leben/world.json`. Zum Ausprobieren braucht es dort keine Einladung, und jeder neue Spieler startet mit 100.000.000 € (`STARTGELD` in der Unit). Deshalb nimmt nginx dort nur Adressen aus dem Heimnetz an, und Port 8080 darf nicht nach außen weitergeleitet werden. HTTPS macht dort nginx mit dem Wildcard-Zertifikat, das die OPNsense per SFTP nach `/etc/ssl/acme/` lädt; `acme-reload.path` lädt nginx danach neu. nginx und die Reload-Dienste sind einmalig eingerichtet und nicht Teil des Ausrollens; nach einer Änderung an `deploy/staging/nginx-maisach.conf` die Datei nach `/etc/nginx/sites-available/maisach` kopieren und `nginx -t && systemctl reload nginx` ausführen.

**Schutz im Spiel:** Der Server prüft jede Aktion gegen feste Listen (`server/aktionen.ts`), lässt auf dem Server nur mit gültiger Einladung hinein (`NUR_MIT_EINLADUNG=1`; der Code ist zu lang zum Raten und steht hinter dem `#`, also in keinem Zugriffsprotokoll), bremst den Chat und trennt Verbindungen, die sich nicht binnen zehn Sekunden anmelden, zu viel schicken oder nichts abholen. Der Proxy begrenzt Anfragen je Anschluss (Karte, Musik und Programm strenger) und nennt den Besucher in `X-Real-IP`; ausgewertet wird das nur mit `TRUST_PROXY=1`. Bei IPv6 zählt das /64-Netz als ein Anschluss. Eine Content-Security-Policy erlaubt der Seite nur eigene Dateien; wer im Client etwas von anderen Servern lädt, muss sie in `server/main.ts` erweitern.

**Impressum und Datenschutz** stehen als eigene Seiten in `public/impressum.html` und `public/datenschutz.html` und sind ohne Einladung erreichbar. Wer ändert, was der Server speichert oder weitergibt (Protokolle, Fristen, Dienste), muss die Datenschutzerklärung mit anpassen.

### Aufbau

```
src/core/      Spielkern ohne Browserbezug: Zeit, Felder, Simulation, Automatik, Tank, Lager und Transport, Betriebe, Energie, Vermögen
src/net/       Protokoll, Verbindung zum Server, Browser-Einstellungen
server/        Mehrspieler-Server: Welt, Spieler, Speichern (data/server/world.json), statische Dateien
deploy/        Container, Traefik, CrowdSec und Einrichtung des Servers; staging/ für die Test-VM
src/config/    alle Spielwerte (Preise, Maschinen, Früchte, Verbrauch) in balance.ts
src/render/    Kartenzeichnung (Kacheln, rough.js), Maschinen-Sprites, Feld-Overlays
src/scenes/    Phaser-Szene: Kamera, Eingabe, Sprites
src/ui/        DOM-Oberfläche: Fenster, Auswahlfeld, Startbildschirm, Anleitung
scripts/       Kartenbau aus OSM-Daten, Audio-Download
public/map/    fertig gebaute Karte (Felder, Straßengraph, Tankstellen, Kraftwerke, Rathaus und alle Betriebe)
public/img/    Wappen der Gemeinde Maisach
public/audio/  Musik und Geräusche
docs/          Screenshots für dieses README
```

Die Karte wird einmalig aus OpenStreetMap-Daten gebaut und ist eingecheckt. Benachbarte Flächen gleicher Art fasst `scripts/merge-fields.ts` zu größeren Feldern zusammen (höchstens 30 ha). Die Biogasanlagen fehlen in OSM, ebenso die Bäckereien im Datenabruf der Karte; ihre Standorte (und die aller anderen Betriebe) stehen fest im Kartenskript (`scripts/build-map.ts`). Der Rohdatencache `data/osm-raw/` ist nicht im Repository. `npm run map:build` lädt ihn bei Bedarf neu über die Overpass-API.

## Quellen und Lizenz

- Kartendaten © OpenStreetMap-Mitwirkende (ODbL). Straßennamen, Grundstücksformen und Tankstellen stammen aus OpenStreetMap.
- Audio (alle CC0): Quellen in `public/audio/CREDITS.txt`.
- Standorte der Biogasanlagen: Marktstammdatenregister der Bundesnetzagentur, Datenlizenz Deutschland – Namensnennung – Version 2.0.
- Standorte von Brauerei, Bäckereien, Gaststätten, Holzbetrieben, Pferdehöfen, Gemüsehöfen, Obsthöfen, Getränkemarkt, Supermärkten und Kraftwerken: OpenStreetMap-Mitwirkende (ODbL). Das Marktstammdatenregister veröffentlicht keine Koordinaten von Solarparks; die Leistungen sind Schätzungen aus der Fläche und für das Spiel verkleinert.
- Wappen der Gemeinde Maisach: [DEU Maisach COA.svg](https://commons.wikimedia.org/wiki/File:DEU_Maisach_COA.svg) von Gliwi, Wikimedia Commons (gemeinfrei). Maisacher Leben ist ein inoffizielles Fanprojekt und nicht von der Gemeinde herausgegeben.
- Schrift: Patrick Hand (OFL).
- Autor: Fabian Janker.
- Lizenz des Codes: GPL-3.0, siehe `LICENSE`.
