// Beschafft die rohen OSM-Daten (Overpass, Fallback Geofabrik) im Overpass-JSON-Format.
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { dirname } from 'node:path';

export const RAW_DIR = 'data/osm-raw';
export const RAW_CACHE = `${RAW_DIR}/maisach-overpass.json`;
const PBF = `${RAW_DIR}/oberbayern-latest.osm.pbf`;
const PBF_URL = 'https://download.geofabrik.de/europe/germany/bayern/oberbayern-latest.osm.pbf';

export interface RawOsm {
  elements: any[];
}

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const QUERY = `[out:json][timeout:180];
area(id:3600933500)->.g;
(
  rel(933500);
  way["highway"](area.g);
  way["building"](area.g);
  way["landuse"](area.g);
  relation["landuse"](area.g);
  way["natural"~"^(wood|water|wetland|scrub)$"](area.g);
  relation["natural"~"^(wood|water)$"](area.g);
  way["waterway"](area.g);
  way["railway"="rail"](area.g);
  way["leisure"~"^(park|pitch|sports_centre)$"](area.g);
  node["place"](area.g);
  node["amenity"="fuel"](area.g);
);
out body; >; out skel qt;`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tryOverpass(url: string): Promise<RawOsm | null> {
  const waits = [10, 20, 40];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      console.log(`Overpass: ${url} (Versuch ${attempt + 1})`);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': 'maisacher-leben-map-builder/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(QUERY),
      });
      const text = await res.text();
      if (res.status === 200) {
        try {
          const json = JSON.parse(text) as RawOsm;
          if (Array.isArray(json.elements) && json.elements.length >= 10000) return json;
          console.log(`  zu wenige Elemente: ${json.elements?.length}`);
        } catch {
          console.log('  Antwort ist kein JSON');
        }
      } else {
        console.log(`  HTTP ${res.status}`);
      }
    } catch (e) {
      console.log(`  Fehler: ${(e as Error).message}`);
    }
    if (attempt < 2) await sleep(waits[attempt]! * 1000);
  }
  return null;
}

// ---------------- Geofabrik-Fallback ----------------
const FB = { minLat: 48.18, maxLat: 48.29, minLon: 11.17, maxLon: 11.35 };

function tagsMatch(t: Record<string, string> | undefined): boolean {
  if (!t) return false;
  if (t.highway || t.building || t.landuse || t.waterway) return true;
  if (t.natural && /^(wood|water|wetland|scrub)$/.test(t.natural)) return true;
  if (t.railway === 'rail') return true;
  if (t.leisure && /^(park|pitch|sports_centre)$/.test(t.leisure)) return true;
  return false;
}

async function downloadPbf() {
  mkdirSync(RAW_DIR, { recursive: true });
  if (existsSync(PBF) && Date.now() - statSync(PBF).mtimeMs < 7 * 86400_000) return;
  console.log(`Lade ${PBF_URL} …`);
  const res = await fetch(PBF_URL, { headers: { 'User-Agent': 'maisacher-leben-map-builder/1.0' } });
  if (!res.ok || !res.body) throw new Error(`Geofabrik HTTP ${res.status}`);
  const tmp = PBF + '.tmp';
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(tmp));
  renameSync(tmp, PBF);
}

async function fromGeofabrik(): Promise<RawOsm> {
  await downloadPbf();
  const { createOSMStream } = await import('osm-pbf-parser-node');
  // Durchlauf 1: Relationen
  const relations: any[] = [];
  const memberWays = new Set<number>();
  for await (const batch of createOSMStream(PBF, { withTags: true, withInfo: false }) as any) {
    for (const item of Array.isArray(batch) ? batch : [batch]) {
      if (item.type !== 'relation') continue;
      const t = item.tags ?? {};
      const keep =
        item.id === 933500 ||
        (t.type === 'multipolygon' && (t.landuse || t.natural === 'wood' || t.natural === 'water'));
      if (!keep) continue;
      relations.push({ type: 'relation', id: item.id, members: item.members, tags: t });
      for (const m of item.members) if (m.type === 'way') memberWays.add(m.ref);
    }
  }
  console.log(`Geofabrik: ${relations.length} Relationen`);
  // Durchlauf 2: Nodes + Ways
  const nodes = new Map<number, { lat: number; lon: number }>();
  const placeNodes: any[] = [];
  const ways: any[] = [];
  for await (const batch of createOSMStream(PBF, { withTags: true, withInfo: false }) as any) {
    for (const item of Array.isArray(batch) ? batch : [batch]) {
      if (item.type === 'node') {
        if (item.lat < FB.minLat || item.lat > FB.maxLat || item.lon < FB.minLon || item.lon > FB.maxLon) continue;
        nodes.set(item.id, { lat: item.lat, lon: item.lon });
        if (item.tags?.place) placeNodes.push({ type: 'node', id: item.id, lat: item.lat, lon: item.lon, tags: item.tags });
      } else if (item.type === 'way') {
        if (!(tagsMatch(item.tags) || memberWays.has(item.id))) continue;
        const refs = (item.refs as number[]).filter((r) => nodes.has(r));
        if (refs.length < 2) continue;
        ways.push({ type: 'way', id: item.id, nodes: refs, tags: item.tags ?? {} });
      }
    }
  }
  const used = new Set<number>();
  for (const w of ways) for (const r of w.nodes) used.add(r);
  const elements: any[] = [];
  const placeIds = new Set(placeNodes.map((n) => n.id));
  for (const id of used) {
    if (placeIds.has(id)) continue;
    const n = nodes.get(id)!;
    elements.push({ type: 'node', id, lat: n.lat, lon: n.lon });
  }
  elements.push(...placeNodes, ...ways, ...relations);
  return { elements };
}

export async function loadRaw(opts: { offline: boolean; geofabrik: boolean }): Promise<RawOsm> {
  if (opts.offline) {
    if (!existsSync(RAW_CACHE)) throw new Error(`--offline: Cache ${RAW_CACHE} fehlt`);
    console.log('Quelle: Cache');
    return JSON.parse(readFileSync(RAW_CACHE, 'utf8'));
  }
  let raw: RawOsm | null = null;
  if (!opts.geofabrik) {
    for (const url of ENDPOINTS) {
      raw = await tryOverpass(url);
      if (raw) {
        console.log(`Quelle: ${url}`);
        break;
      }
    }
  }
  if (!raw) {
    raw = await fromGeofabrik();
    console.log('Quelle: Geofabrik');
  }
  mkdirSync(dirname(RAW_CACHE), { recursive: true });
  writeFileSync(RAW_CACHE, JSON.stringify(raw));
  return raw;
}
