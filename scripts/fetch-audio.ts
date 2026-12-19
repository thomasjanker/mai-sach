// Lädt die CC0-Audiodateien nach public/audio/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { unzipSync } from 'fflate';

const UA = { 'User-Agent': 'Mozilla/5.0' };
const OUT = 'public/audio';
mkdirSync(OUT, { recursive: true });

async function get(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

const direct: [string, string][] = [
  ['https://opengameart.org/sites/default/files/softpianoemotional1.ogg', 'musik_klavier.ogg'],
  ['https://opengameart.org/sites/default/files/first_light_particles_1.mp3', 'musik_licht.mp3'],
  ['https://cdn.freesound.org/previews/440/440591_166713-hq.mp3', 'maschine.mp3'],
];
for (const [url, name] of direct) {
  const data = await get(url);
  writeFileSync(`${OUT}/${name}`, data);
  console.log(`${name}: ${data.length} Bytes`);
}

const zip = unzipSync(await get('https://opengameart.org/sites/default/files/kenney_interfaceSounds.zip'));
const ui: [string, string][] = [
  ['Audio/click_001.ogg', 'click.ogg'],
  ['Audio/select_001.ogg', 'select.ogg'],
  ['Audio/confirmation_001.ogg', 'confirm.ogg'],
  ['Audio/error_001.ogg', 'error.ogg'],
  ['Audio/drop_002.ogg', 'post.ogg'],
];
for (const [src, name] of ui) {
  const key = Object.keys(zip).find((k) => k === src || k.endsWith('/' + src));
  if (!key) throw new Error(`${src} nicht im ZIP (${Object.keys(zip).slice(0, 10).join(', ')} …)`);
  writeFileSync(`${OUT}/${name}`, zip[key]!);
  console.log(`${name}: ${zip[key]!.length} Bytes`);
}

writeFileSync(
  `${OUT}/CREDITS.txt`,
  `Audio-Quellen (alle CC0 / Public Domain)

musik_klavier.ogg – "Soft Piano Emotional 1" von Tozan
  https://opengameart.org/content/soft-piano-emotional-1 – CC0
musik_licht.mp3 – "First Light Particles" von Yoiyami
  https://opengameart.org/content/first-light-particles-%E2%80%93-cc0-atmospheric-pianoambient-track – CC0
maschine.mp3 – "Lawn tractor loop" von ursenfuns (Freesound #440591)
  https://freesound.org/s/440591/ – CC0
click.ogg, select.ogg, confirm.ogg, error.ogg, post.ogg – Kenney "Interface Sounds"
  https://opengameart.org/content/interface-sounds – CC0
`,
);
console.log('Fertig.');
