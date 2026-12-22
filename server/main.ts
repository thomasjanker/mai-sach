import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { MP } from '../src/config/balance';
import type { MapData } from '../src/core/mapTypes';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Bremse, Eimer } from './bremse';
import { SAVE_VERSIONS, World, type SavedWorld } from './world';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(ROOT, 'data/server'));
/** Nur gesetzt, wenn die Umgebung eine Geschwindigkeit vorgibt; sonst gilt die Wahl im Warteraum. */
const SPEED = process.env.SPEED ? Number(process.env.SPEED) : undefined;
const WORLD_FILE = join(DATA_DIR, 'world.json');
/** Ohne Wert ist das Spiel offen (Entwicklung); auf der VM steht es in /etc/maisacher-leben.env. */
const PASSWORD = process.env.GAME_PASSWORD ?? '';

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
interface Sock { ws: WebSocket; ip: string; alive: boolean; greeted: boolean; playerId: string | null; token: string | null; guestId: string }
const socks = new Set<Sock>();

/** Schutz vor Missbrauch aus dem Internet; Menschen kommen an keine dieser Grenzen. Je Adresse, ein ganzer Haushalt kann sich eine teilen. */
const GRENZEN = { verbindungenJeAdresse: 20, unangemeldet: 100, anmeldefristMs: 10_000 } as const;
const falschePasswoerter = new Bremse(5, 1 / 120); // 5 Fehlversuche, danach einer alle 2 Minuten
const chatBremse = new Bremse(8, 1);

/** Adresse des Besuchers. X-Real-IP zählt nur vom nginx auf diesem Rechner, sonst könnte jeder eine erfinden. */
const adresse = (req: IncomingMessage): string => {
  const direkt = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  const echt = req.headers['x-real-ip'];
  return (direkt === '127.0.0.1' || direkt === '::1') && typeof echt === 'string' ? echt : direkt;
};
/** Noch Platz für eine Verbindung von dieser Adresse? */
const platzFrei = (ip: string): boolean => {
  let gleiche = 0;
  let fremde = 0;
  for (const s of socks) {
    if (s.ip === ip) gleiche++;
    if (!s.greeted) fremde++;
  }
  return gleiche < GRENZEN.verbindungenJeAdresse && fremde < GRENZEN.unangemeldet;
};

// maxPayload: die größte echte Nachricht ist wenige hundert Byte; ohne Grenze nimmt ws 100 MB an.
const wss = new WebSocketServer({
  server: http, path: '/ws', perMessageDeflate: true, maxPayload: 16 * 1024,
  verifyClient: ({ req }, done) => done(platzFrei(adresse(req)), 503),
});

const send = (s: Sock, msg: ServerMsg): void => {
  if (s.ws.readyState === s.ws.OPEN) s.ws.send(JSON.stringify(msg));
};
/** Lobby-Stand an alle; erst nach dem „hello“, sonst wüsste der Client nicht, dass sein Spielstand noch da ist. */
const broadcastLobby = (): void => {
  for (const s of socks) if (s.greeted) send(s, world.lobby(s.token));
};

wss.on('connection', (ws, req) => {
  const sock: Sock = { ws, ip: adresse(req), alive: true, greeted: false, playerId: null, token: null, guestId: `g-${crypto.randomUUID()}` };
  socks.add(sock);
  const frist = setTimeout(() => { if (!sock.greeted) ws.terminate(); }, GRENZEN.anmeldefristMs);
  const nachrichten = new Eimer(60, 20, Date.now());
  ws.on('pong', () => { sock.alive = true; });

  ws.on('message', (raw) => {
    if (!nachrichten.nimm(Date.now())) {
      ws.terminate();
      return;
    }
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw.toString()) as ClientMsg;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t !== 'hello' && !sock.greeted) return; // ohne Anmeldung (samt Passwort) geht nichts
    switch (msg.t) {
      case 'hello': {
        if (sock.greeted) return;
        const token = typeof msg.token === 'string' ? msg.token : null;
        const p = token ? world.byToken(token) : undefined;
        // Wer schon mitspielt, hat sich mit seiner Anmeldemarke ausgewiesen
        if (PASSWORD && !p) {
          const now = Date.now();
          const gesperrt = falschePasswoerter.leer(sock.ip, now); // dann zählt auch das richtige nicht, sonst ließe sich weiterraten
          if (gesperrt || msg.pass !== PASSWORD) {
            if (msg.pass) falschePasswoerter.nimm(sock.ip, now); // ein leeres ist nur die erste Nachfrage
            send(sock, { t: 'locked', gesperrt });
            ws.close();
            return;
          }
          falschePasswoerter.vergiss(sock.ip);
        }
        sock.token = token;
        sock.greeted = true;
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
        const r = world.join(msg.name, msg.hofId, Date.now());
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
        // Kein Number()/String() auf Fremddaten: {"toString":1} würde werfen und den Server beenden.
        const seq = typeof msg.seq === 'number' ? msg.seq : 0;
        const result = world.act(sock.playerId, seq, msg.op, msg.args);
        send(sock, { t: 'res', seq, result });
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
        if (world.setSpeed(sock.playerId, msg.speed)) broadcastLobby();
        break;
      }
      case 'chat': {
        if (!chatBremse.nimm(sock.ip, Date.now())) return;
        const line = sock.playerId
          ? world.say(sock.playerId, msg.text, Date.now())
          : world.sayGuest(sock.guestId, msg.text, Date.now());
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
    clearTimeout(frist);
    socks.delete(sock);
    if (sock.playerId) world.setConnected(sock.playerId, false, Date.now());
    if (sock.greeted) broadcastLobby();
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
  // Abgerissene Verbindungen (Gerät aus, Netz weg) erkennen: Wer auf den letzten Ping nicht geantwortet hat, ist weg
  for (const s of socks) {
    if (!s.alive) { s.ws.terminate(); continue; }
    s.alive = false;
    s.ws.ping();
  }
  falschePasswoerter.aufraeumen(Date.now());
  chatBremse.aufraeumen(Date.now());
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

http.listen(PORT, () => console.log(`Server läuft auf Port ${PORT}${PASSWORD ? '' : ' (ohne Spiel-Passwort, offen für alle)'}`));
