import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { MP } from '../src/config/balance';
import type { MapData } from '../src/core/mapTypes';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { SAVE_VERSIONS, World, type SavedWorld } from './world';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(ROOT, 'data/server'));
/** Nur gesetzt, wenn die Umgebung eine Geschwindigkeit vorgibt; sonst gilt die Wahl im Warteraum. */
const SPEED = process.env.SPEED ? Number(process.env.SPEED) : undefined;
const WORLD_FILE = join(DATA_DIR, 'world.json');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const map = JSON.parse(readFileSync(join(ROOT, 'public/map/maisach.json'), 'utf8')) as MapData;
const saved = existsSync(WORLD_FILE) ? (JSON.parse(readFileSync(WORLD_FILE, 'utf8')) as SavedWorld) : null;
if (saved && !SAVE_VERSIONS.includes(saved.version)) console.log('Alter Speicherstand verworfen, neue Runde im Warteraum');
const world = World.load(map, saved, { speed: SPEED, now: Date.now() });

function saveWorld(): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${WORLD_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(world.serialize()));
  renameSync(tmp, WORLD_FILE);
}

// ---------- HTTP: statische Dateien aus dist/ ----------
const http = createServer((req, res) => {
  if (!existsSync(DIST)) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end('Bitte zuerst npm run build ausführen');
    return;
  }
  let path: string;
  try {
    path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(DIST, path));
  if (file !== DIST && !file.startsWith(DIST + sep)) {
    res.writeHead(404).end('Nicht gefunden');
    return;
  }
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
  }
});

// ---------- WebSocket ----------
/** guestId: Absenderkennung im Chat, solange man noch nicht mitspielt. */
interface Sock { ws: WebSocket; greeted: boolean; playerId: string | null; token: string | null; guestId: string }
const socks = new Set<Sock>();
const wss = new WebSocketServer({ server: http, path: '/ws', perMessageDeflate: true });

const send = (s: Sock, msg: ServerMsg): void => {
  if (s.ws.readyState === s.ws.OPEN) s.ws.send(JSON.stringify(msg));
};
/** Lobby-Stand an alle; erst nach dem „hello“, sonst wüsste der Client nicht, dass sein Spielstand noch da ist. */
const broadcastLobby = (): void => {
  for (const s of socks) if (s.greeted) send(s, world.lobby(s.token));
};

wss.on('connection', (ws) => {
  const sock: Sock = { ws, greeted: false, playerId: null, token: null, guestId: `g-${crypto.randomUUID()}` };
  socks.add(sock);

  ws.on('message', (raw) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw.toString()) as ClientMsg;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'hello': {
        const token = typeof msg.token === 'string' ? msg.token : null;
        sock.token = token;
        sock.greeted = true;
        const p = token ? world.byToken(token) : undefined;
        if (p) {
          for (const other of socks) {
            if (other !== sock && other.playerId === p.id) {
              other.playerId = null;
              send(other, { t: 'kicked', reason: 'Das Spiel wurde in einem anderen Fenster geöffnet.' });
              other.ws.close();
            }
          }
          sock.playerId = p.id;
          world.setConnected(p.id, true, Date.now());
        }
        send(sock, { t: 'chatlog', you: sock.playerId ?? sock.guestId, lines: world.chat });
        broadcastLobby();
        break;
      }
      case 'join': {
        if (sock.playerId) return;
        const r = world.join(String(msg.name ?? ''), String(msg.hofId ?? ''), Date.now());
        if (r.ok) {
          sock.playerId = r.player.id;
          sock.token = r.player.token;
          console.log(`Beitritt: ${r.player.name} (${r.player.state.hofId})`);
          send(sock, { t: 'joined', token: r.player.token, playerId: r.player.id });
          send(sock, { t: 'chatlog', you: r.player.id, lines: world.chat });
          broadcastLobby();
        } else {
          send(sock, { t: 'error', reason: r.reason });
          send(sock, world.lobby(sock.token));
        }
        break;
      }
      case 'act': {
        if (!sock.playerId) return;
        const result = world.act(sock.playerId, Number(msg.seq) || 0, msg.op, msg.args);
        send(sock, { t: 'res', seq: Number(msg.seq) || 0, result });
        break;
      }
      case 'ready': {
        if (!sock.playerId) return;
        if (world.setReady(sock.playerId, msg.ready === true)) console.log('Runde gestartet');
        broadcastLobby();
        break;
      }
      case 'speed': {
        if (!sock.playerId) return;
        if (world.setSpeed(sock.playerId, Number(msg.speed))) broadcastLobby();
        break;
      }
      case 'chat': {
        if (!sock.greeted) return;
        const line = sock.playerId
          ? world.say(sock.playerId, msg.text, Date.now())
          : world.sayGuest(sock.guestId, msg.name, msg.text, Date.now());
        if (line) for (const s of socks) if (s.greeted) send(s, { t: 'chat', line });
        break;
      }
      case 'endAll': {
        const r = sock.playerId ? world.endAll(sock.playerId) : null;
        if (!r) return;
        for (const s of socks) {
          if (!s.playerId) continue;
          send(s, { t: 'ended', ...r });
          s.playerId = null;
          s.token = null;
        }
        console.log(`Runde beendet von ${r.by}`);
        saveWorld();
        broadcastLobby();
        break;
      }
      case 'leave': {
        if (!sock.playerId) return;
        const p = world.byId(sock.playerId);
        if (p) console.log(`Verlassen: ${p.name}`);
        world.remove(sock.playerId);
        for (const s of socks) {
          if (s.playerId === sock.playerId) {
            s.playerId = null;
            s.token = null;
            send(s, { t: 'kicked', reason: 'Du hast das Spiel verlassen.' });
          }
        }
        broadcastLobby();
        break;
      }
    }
  });

  ws.on('close', () => {
    socks.delete(sock);
    if (sock.playerId) world.setConnected(sock.playerId, false, Date.now());
    broadcastLobby();
  });
  ws.on('error', () => ws.terminate());
});

// ---------- Takte ----------
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = (now - last) / 1000;
  last = now;
  if (world.anyConnected()) world.tick(dt);
}, MP.tickMs);

setInterval(() => {
  if (world.phase !== 'laeuft') return;
  for (const s of socks) if (s.playerId) s.ws.send(world.snapshotJson(s.playerId));
  world.wegeVersendet();
}, MP.snapshotMs);

setInterval(() => {
  for (const name of world.expire(Date.now())) console.log(`Ausgeschieden (${MP.idleMinutes} min getrennt): ${name}`);
  broadcastLobby();
}, 60_000);

setInterval(saveWorld, 30_000);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    saveWorld();
    process.exit(0);
  });
}

http.listen(PORT, () => console.log(`Server läuft auf Port ${PORT}`));
