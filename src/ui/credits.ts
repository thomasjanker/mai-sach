// Technik und Quellen: auf der Startseite und (nur die Quellen) in den Einstellungen.

export const TECHNIK: string[] = [
  'TypeScript im Browser und auf dem Server; der Spielkern läuft auf beiden Seiten.',
  'Phaser 4 (WebGL) für die Karte und die Fahrzeuge, rough.js für den gezeichneten Stil, die Oberfläche ist reines HTML und CSS.',
  'Node.js-Server mit WebSocket (ws): Er rechnet die Simulation für alle Spieler.',
  'Vite baut das Spiel, Vitest testet es.',
  'Die Karte entsteht einmalig aus OpenStreetMap-Daten (Overpass-API, osmtogeojson, polygon-clipping).',
];

export const QUELLEN: string[] = [
  'Kartendaten © OpenStreetMap-Mitwirkende, Lizenz ODbL (https://www.openstreetmap.org/copyright): Straßen, Grundstücke, Gebäude, Tankstellen und die Standorte der Betriebe und Kraftwerke.',
  'Standorte der Biogasanlagen: Marktstammdatenregister der Bundesnetzagentur (Datenlizenz Deutschland – Namensnennung – Version 2.0).',
  'Namen und Adressen der Holzbetriebe, Pferdehöfe, Gemüsehöfe, Obsthöfe, Viehzuchtbetriebe und Metzger, des Getränkemarkts und der Supermärkte: deren Websites und Branchenverzeichnisse.',
  'Solarerträge: Referenzwerte für Maisach aus PVGIS (Europäische Kommission).',
  'Musik: „Soft Piano Emotional 1“ von Tozan (CC0); „First Light Particles“ von Yoiyami (CC0).',
  'Geräusch: „Lawn tractor loop“ von ursenfuns, Freesound #440591 (CC0).',
  'Klick- und Benachrichtigungstöne: Kenney „Interface Sounds“ (CC0).',
  'Wappen der Gemeinde Maisach: „DEU Maisach COA.svg“ von Gliwi, Wikimedia Commons (gemeinfrei). Inoffizielles Fanprojekt, nicht von der Gemeinde Maisach herausgegeben.',
  'Schrift: Patrick Hand (OFL).',
];
