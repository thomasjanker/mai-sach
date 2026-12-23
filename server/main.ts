import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { MP } from '../src/config/balance';
import type { MapData } from '../src/core/mapTypes';
import { SAVE_VERSIONS } from '../src/core/speicherstand';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { anschluss } from './adresse';
import { Bremse, Eimer } from './bremse';
import { Einladungen } from './einladungen';
import { World, type SavedWorld } from './world';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(ROOT, 'data/server'));
/** Nur gesetzt, wenn die Umgebung eine Geschwindigkeit vorgibt; sonst gilt die Wahl im Warteraum. */
const SPEED = process.env.SPEED ? Number(process.env.SPEED) : undefined;
/** Nur gesetzt, wenn die Umgebung ein anderes Startguthaben vorgibt (Staging, zum Ausprobieren). */
const STARTGELD = process.env.STARTGELD ? Number(process.env.STARTGELD) : undefined;
const WORLD_FILE = join(DATA_DIR, 'world.json');
/** Nur setzen, wenn der Server ausschließlich über einen Proxy erreichbar ist: Dann nennt X-Real-IP den Besucher. */
const HINTER_PROXY = process.env.TRUST_PROXY === '1';
/** Ohne die Variable ist das Spiel offen (Entwicklung, Staging); sonst kommt nur hinein, wer in DATA_DIR/einladungen.txt steht. */
const einladungen = process.env.NUR_MIT_EINLADUNG === '1' ? new Einladungen(join(DATA_DIR, 'einladungen.txt')) : null;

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
const world = loadWorld();

/** Einen unlesbaren Spielstand zur Seite legen, statt gar nicht mehr zu starten. */
function loadWorld(): World {
  const opts = { speed: SPEED, startMoney: STARTGELD, now: Date.now() };
  if (!existsSync(WORLD_FILE)) return World.load(map, null, opts);
  try {
    const saved = JSON.parse(readFileSync(WORLD_FILE, 'utf8')) as SavedWorld;
    if (!SAVE_VERSIONS.includes(saved.version)) console.log('Alter Speicherstand verworfen, neue Runde im Warteraum');
    return World.load(map, saved, opts);
  } catch (err) {
    const beiseite = `${WORLD_FILE}.kaputt-${Date.now()}`;
    renameSync(WORLD_FILE, beiseite);
    console.error(`Speicherstand unlesbar, neue Runde im Warteraum. Er liegt jetzt unter ${beiseite}:`, err);
    return World.load(map, null, opts);
  }
}

function saveWorld(): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${WORLD_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(world.serialize()), { flush: true }); // sonst kann die Datei nach einem Stromausfall leer sein
  renameSync(tmp, WORLD_FILE);
}

/**
 * Was die Seite laden und ausführen darf; eingeschleuster Code liefe damit nicht. Einbetten in fremde Seiten ist gesperrt.
 * Der eigene WebSocket steht ausdrücklich da, weil ältere Safaris ihn unter 'self' nicht verstehen.
 */
const csp = (host: string | undefined): string => {
  const ws = host && /^[\w.:-]+$/.test(host) ? ` ws://${host} wss://${host}` : '';
  return "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; "
    + `connect-src 'self' blob: data:${ws}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
};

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
    const info = statSync(file);
    if (!info.isFile()) throw new Error('Kein Dateiname');
    // Dateien in assets/ tragen eine Prüfsumme im Namen und ändern sich nie; bei allen anderen fragt der Browser nach
    const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const ext = extname(file).toLowerCase();
    const headers: Record<string, string> = {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
      etag,
    };
    if (ext === '.html') headers['content-security-policy'] = csp(req.headers.host);
    if (req.headers['if-none-match'] === etag) res.writeHead(304, headers).end();
    else res.writeHead(200, headers).end(readFileSync(file));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
  }
});

// ---------- WebSocket ----------
/** guestId: Absenderkennung im Chat, solange man noch nicht mitspielt. */
interface Sock { ws: WebSocket; ip: string; alive: boolean; greeted: boolean; playerId: string | null; token: string | null; guestId: string; einladung: string | null }
const socks = new Set<Sock>();

/** Schutz vor Missbrauch aus dem Internet; Menschen kommen an keine dieser Grenzen. Je Adresse, ein ganzer Haushalt kann sich eine teilen. */
const GRENZEN = { verbindungenJeAdresse: 20, unangemeldet: 100, anmeldefristMs: 10_000, sendepufferByte: 4 * 1024 * 1024 } as const;
const chatBremse = new Bremse(8, 1);

/** Anschluss des Besuchers. */
const adresse = (req: IncomingMessage): string => {
  const echt = req.headers['x-real-ip'];
  return anschluss(HINTER_PROXY && typeof echt === 'string' ? echt : req.socket.remoteAddress ?? '');
};
/** Noch Platz für eine Verbindung von dieser Adresse? */
const platzFrei = (ip: string): boolean => {
  let gleiche = 0;
  for (const s of socks) if (s.ip === ip) gleiche++;
  return gleiche < GRENZEN.verbindungenJeAdresse;
};
/** Bei Andrang weicht die älteste unangemeldete Verbindung: Echte Besucher melden sich sofort an, stumme verstopfen so nicht den Eingang. */
const platzSchaffen = (): void => {
  const fremde = [...socks].filter((s) => !s.greeted);
  if (fremde.length <= GRENZEN.unangemeldet) return;
  socks.delete(fremde[0]!);
  fremde[0]!.ws.terminate();
};

// maxPayload: die größte echte Nachricht ist wenige hundert Byte; ohne Grenze nimmt ws 100 MB an.
const wss = new WebSocketServer({
  server: http, path: '/ws', perMessageDeflate: true, maxPayload: 16 * 1024,
  verifyClient: ({ req }, done) => done(platzFrei(adresse(req)), 503),
});

const sendText = (s: Sock, text: string): void => {
  if (s.ws.readyState !== s.ws.OPEN) return;
  // Wer nichts abholt, würde sonst den Speicher füllen
  if (s.ws.bufferedAmount > GRENZEN.sendepufferByte) s.ws.terminate();
  else s.ws.send(text);
};
const send = (s: Sock, msg: ServerMsg): void => sendText(s, JSON.stringify(msg));
/** Der Spieler ist nicht mehr dabei: seinen Fenstern den Grund sagen. */
const kick = (playerId: string, reason: string): void => {
  for (const s of socks) {
    if (s.playerId !== playerId) continue;
    s.playerId = null;
    s.token = null;
    send(s, { t: 'kicked', reason });
  }
};
/** Lobby-Stand an alle; erst nach dem „hello“, sonst wüsste der Client nicht, dass sein Spielstand noch da ist. */
const broadcastLobby = (): void => {
  for (const s of socks) if (s.greeted) send(s, world.lobby(s.token));
};

wss.on('connection', (ws, req) => {
  const sock: Sock = { ws, ip: adresse(req), alive: true, greeted: false, playerId: null, token: null, guestId: `g-${crypto.randomUUID()}`, einladung: null };
  socks.add(sock);
  platzSchaffen();
  const frist = setTimeout(() => { if (!sock.greeted) ws.terminate(); }, GRENZEN.anmeldefristMs);
  const nachrichten = new Eimer(60, 20, Date.now());
  /** Zählt alles, was hereinkommt; false: zu viel auf einmal, Verbindung getrennt. */
  const erlaubt = (): boolean => {
    if (nachrichten.nimm(Date.now())) return true;
    ws.terminate();
    return false;
  };
  ws.on('ping', erlaubt);
  ws.on('pong', () => { if (erlaubt()) sock.alive = true; });

  ws.on('message', (raw) => {
    if (!erlaubt()) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw.toString()) as ClientMsg;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t !== 'hello' && !sock.greeted) return; // ohne Anmeldung (samt Einladung) geht nichts
    switch (msg.t) {
      case 'hello': {
        if (sock.greeted) return;
        const token = typeof msg.token === 'string' ? msg.token : null;
        let p = token ? world.byToken(token) : undefined;
        if (einladungen) {
          const name = einladungen.name(msg.einladung);
          if (name === null) { send(sock, { t: 'locked' }); ws.close(); return; } // gilt auch für Mitspieler: gelöschte Zeile = kein Zugang
          sock.einladung = msg.einladung as string;
          p = world.mitEinladung(sock.einladung, token);
          send(sock, { t: 'eingeladen', name }); // vor der Lobby
        }
        // Die Marke eines Spielers mit anderer Einladung darf dessen Hof nicht öffnen
        sock.token = p ? p.token : token && !world.byToken(token) ? token : null;
        sock.greeted = true;
        if (p) {
          for (const other of socks) {
            if (other !== sock && other.playerId === p.id) {
              other.playerId = null;
              send(other, { t: 'kicked', reason: 'Das Spiel wurde in einem anderen Fenster oder auf einem anderen Gerät geöffnet.' });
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
        const r = world.join(msg.name, msg.hofId, Date.now(), sock.einladung);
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
        const { playerId } = sock;
        console.log(`Verlassen: ${world.byId(playerId)?.name}`);
        world.remove(playerId);
        kick(playerId, 'Du hast das Spiel verlassen.');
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
  for (const s of socks) if (s.playerId) sendText(s, world.snapshotJson(s.playerId));
  world.wegeVersendet();
}, MP.snapshotMs);

setInterval(() => {
  // Abgerissene Verbindungen (Gerät aus, Netz weg) erkennen: Wer auf den letzten Ping nicht geantwortet hat, ist weg
  for (const s of socks) {
    if (!s.alive) { s.ws.terminate(); continue; }
    s.alive = false;
    s.ws.ping();
    // Zurückgenommene Einladung: Der Client verbindet sich neu, bekommt „locked“ und lädt die Seite neu
    if (s.einladung && einladungen!.name(s.einladung) === null) s.ws.close();
  }
  chatBremse.aufraeumen(Date.now());
  for (const name of world.expire(Date.now())) console.log(`Ausgeschieden (${MP.idleMinutes} min getrennt): ${name}`);
  for (const p of world.clearWaitingRoom(Date.now())) {
    console.log(`Platz verloren (${MP.startFristMinutes} min nicht „Start“ gedrückt): ${p.name}`);
    kick(p.id, `Die anderen haben ${MP.startFristMinutes} Minuten auf dein „Start“ gewartet. Dein Platz ist wieder frei.`);
  }
  broadcastLobby();
}, 60_000);

setInterval(saveWorld, 30_000);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    saveWorld();
    process.exit(0);
  });
}

http.listen(PORT, () => console.log(`Server läuft auf Port ${PORT}${einladungen ? '' : ' (ohne Einladungen, offen für alle)'}`));
