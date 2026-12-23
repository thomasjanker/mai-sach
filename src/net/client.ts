import type { Fahrten } from '../core/fahrten';
import type { FieldsEvent, GameStore } from '../core/store';
import type { GameState } from '../core/types';
import type { RivalIndex } from '../core/world';
import { formatEuro } from '../core/format';
import { el } from '../ui/dom';
import { showOverlay } from '../ui/overlay';
import { ACTION_OPS, type ClientMsg, type LobbyMsg, type ServerMsg } from './protocol';
import { savePrefs, type Prefs } from './prefs';

type Handler = (m: ServerMsg) => void;

/** WebSocket zum Server; der Socket lässt sich ersetzen, die Abonnenten bleiben. */
export class Connection {
  private ws!: WebSocket;
  private handlers = new Map<string, Set<Handler>>();
  private closers = new Set<() => void>();

  private constructor(private url: string) {}

  static defaultUrl(): string {
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  static async open(url: string = Connection.defaultUrl()): Promise<Connection> {
    const c = new Connection(url);
    await c.reopen();
    return c;
  }

  /** Neuen Socket aufbauen und den alten ablösen. */
  reopen(): Promise<void> {
    const old = this.ws;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      ws.onopen = () => {
        this.ws = ws;
        if (old && old !== ws) {
          old.onclose = null;
          old.onmessage = null;
          old.close();
        }
        resolve();
      };
      ws.onerror = () => reject(new Error('Server nicht erreichbar'));
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        let msg: ServerMsg;
        try {
          msg = JSON.parse(ev.data as string) as ServerMsg;
        } catch {
          return;
        }
        for (const fn of [...(this.handlers.get(msg.t) ?? [])]) fn(msg);
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        for (const fn of [...this.closers]) fn();
      };
    });
  }

  /** Endgültig trennen: Niemand wird mehr benachrichtigt, es gibt also keinen neuen Versuch. */
  close(): void {
    this.handlers.clear();
    this.closers.clear();
    this.ws.close();
  }

  send(msg: ClientMsg): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  on<T extends ServerMsg['t']>(t: T, fn: (m: Extract<ServerMsg, { t: T }>) => void): () => void {
    let set = this.handlers.get(t);
    if (!set) this.handlers.set(t, (set = new Set()));
    set.add(fn as Handler);
    return () => set!.delete(fn as Handler);
  }

  /** Erste Nachricht eines der genannten Typen. */
  next(...types: ServerMsg['t'][]): Promise<ServerMsg> {
    return new Promise((resolve) => {
      const offs = types.map((t) => this.on(t, (m) => {
        for (const off of offs) off();
        resolve(m);
      }));
    });
  }

  onClose(fn: () => void): () => void {
    this.closers.add(fn);
    return () => this.closers.delete(fn);
  }
}

/** Anmeldung beim Server, auch nach einem Verbindungsabbruch. */
export const hello = (prefs: Prefs): ClientMsg => ({ t: 'hello', token: prefs.token, einladung: prefs.einladung });

const sig = (v: unknown): string => JSON.stringify(v);

/**
 * Hängt den Store an den Server: Aktionen laufen zuerst lokal (sofortige Rückmeldung) und gehen dann an den Server,
 * der Spielstand kommt vom Server zurück und ersetzt den lokalen.
 */
export function attachRemote(store: GameStore, rivals: RivalIndex, conn: Connection, prefs: Prefs, fahrten: Fahrten): void {
  let sentSeq = 0;
  const target = store as unknown as Record<string, (...a: unknown[]) => { ok: boolean; reason?: string } | void>;
  for (const op of ACTION_OPS) {
    const local = target[op]!.bind(store);
    target[op] = (...args: unknown[]) => {
      const r = local(...args);
      if (!r || r.ok) conn.send({ t: 'act', seq: ++sentSeq, op, args });
      return r;
    };
  }

  conn.on('res', (m) => {
    if (!m.result.ok) store.emit('notice', m.result.reason);
  });

  const rivalFieldIds = () => new Set(rivals.rivals().flatMap((r) => r.fields));

  conn.on('state', (msg) => {
    fahrten.receive(msg); // vor dem ack-Vergleich: sonst stünden die Fahrzeuge nach jeder eigenen Aktion
    const s = store.state;
    if (msg.ack < sentSeq) {
      // Eigene Aktionen sind noch unterwegs: lokalen Stand behalten, nur die Mitspieler übernehmen
      rivals.set(msg.rivals);
      store.emit('rivals');
      return;
    }
    const before = {
      day: s.day,
      fields: new Map(Object.entries(s.fields).map(([id, fs]) => [id, sig(fs)])),
      owned: new Set(Object.entries(s.fields).filter(([, fs]) => fs.owned).map(([id]) => id)),
      energie: sig(s.energie),
      storage: sig(s.storage) + sig(s.betriebe),
      seeds: sig(s.seeds),
      verteilung: sig(s.verteilung) + sig(s.verteilungOffen),
      mail: `${s.nextMailId}/${store.unreadCount()}`,
      rivalFields: rivalFieldIds(),
    };
    const settings = s.settings;
    const camera = s.camera;
    Object.assign(s, msg.you, { settings, camera } satisfies Partial<GameState>);
    rivals.set(msg.rivals);

    const ids = new Set<string>();
    let ownership = false;
    for (const [id, fs] of Object.entries(s.fields)) {
      if (before.fields.get(id) !== sig(fs)) ids.add(id);
      if (fs.owned !== before.owned.has(id)) ownership = true;
    }
    for (const id of before.fields.keys()) if (!(id in s.fields)) { ids.add(id); ownership = true; }
    const after = rivalFieldIds();
    for (const id of after) if (!before.rivalFields.has(id)) { ids.add(id); ownership = true; }
    for (const id of before.rivalFields) if (!after.has(id)) { ids.add(id); ownership = true; }

    if (s.day !== before.day) store.emit('day');
    if (ids.size) store.emit('fields', { ids: [...ids], ownership } satisfies FieldsEvent);
    if (sig(s.energie) !== before.energie) store.emit('energy');
    if (sig(s.storage) + sig(s.betriebe) !== before.storage) store.emit('storage');
    if (sig(s.seeds) !== before.seeds) store.emit('seeds');
    if (sig(s.verteilung) + sig(s.verteilungOffen) !== before.verteilung) store.emit('verteilung');
    if (`${s.nextMailId}/${store.unreadCount()}` !== before.mail) store.emit('mail');
    store.emit('money');
    store.emit('machines');
    store.emit('rivals');
    const sel = store.selection;
    if (sel?.type === 'machine' && !s.machines.some((m) => m.id === sel.id)) store.select(null);
  });
}

/**
 * Overlay für angemeldete Spieler: bei Verbindungsabbruch alle 2 s neu verbinden (Rückkehr in den eigenen Hof oder Hinweis zum Ausscheiden),
 * und die Schlusswertung, wenn jemand das Spiel für alle beendet.
 */
export function watchConnection(conn: Connection, prefs: Prefs): void {
  let overlay: HTMLElement | null = null;
  let final = false;

  const show = (text: string | Node, action?: { label: string; run: () => void }) => {
    overlay?.remove();
    overlay = showOverlay(text, action);
  };
  const hide = () => {
    overlay?.remove();
    overlay = null;
  };
  const restart = () => {
    prefs.token = null;
    savePrefs(prefs);
    location.reload();
  };

  conn.on('kicked', (m) => {
    final = true;
    show(m.reason, { label: 'Neu laden', run: () => location.reload() });
  });

  conn.on('ended', (m) => {
    final = true;
    const headline = m.by === prefs.name ? 'Du hast das Spiel für alle beendet.' : `${m.by} hat das Spiel für alle beendet.`;
    show(el('div', {},
      el('div', {}, headline),
      el('table', {},
        el('tr', {}, el('th', {}, 'Platz'), el('th', {}, 'Spieler'), el('th', {}, 'Hof'), el('th', {}, 'Vermögen')),
        ...m.ranking.map((r, i) => el('tr', {}, el('td', {}, `${i + 1}.`), el('td', {}, r.name), el('td', {}, r.hof), el('td', { class: 'num' }, formatEuro(r.vermoegen)))))),
    { label: 'Neue Runde', run: restart });
  });

  const retry = async (): Promise<void> => {
    if (final) return;
    try {
      await conn.reopen();
    } catch {
      setTimeout(retry, 2000);
      return;
    }
    conn.send(hello(prefs));
    const lobby = (await conn.next('lobby', 'kicked', 'locked')) as LobbyMsg | Extract<ServerMsg, { t: 'kicked' | 'locked' }>;
    if (lobby.t === 'kicked') return;
    if (lobby.t === 'locked') return location.reload(); // Einladung zurückgenommen: beim Neuladen steht der Hinweis da
    if (lobby.resume) {
      hide();
    } else {
      final = true;
      show('Dein Hof ist wieder frei: Die Runde wurde beendet oder du warst länger als 30 Minuten weg.', { label: 'Neu starten', run: restart });
    }
  };

  conn.onClose(() => {
    if (final) return;
    show('Verbindung zum Server getrennt – neuer Versuch …');
    setTimeout(retry, 2000);
  });
}

/** Spiel verlassen: Hof, Felder und Besitz werden für andere frei, der Browser vergisst die Anmeldung. */
export function leave(conn: Connection, prefs: Prefs): void {
  conn.send({ t: 'leave' });
  prefs.token = null;
  savePrefs(prefs);
  let done = false;
  const reload = () => {
    if (done) return;
    done = true;
    location.reload();
  };
  conn.on('kicked', reload);
  setTimeout(reload, 1000);
}
