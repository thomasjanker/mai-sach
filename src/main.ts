import '@fontsource/patrick-hand';
import Phaser from 'phaser';
import './ui/ui.css';
import { MP } from './config/balance';
import { Fahrten } from './core/fahrten';
import type { MapData } from './core/mapTypes';
import { createNewGame } from './core/newGame';
import { GameStore } from './core/store';
import type { GameState } from './core/types';
import { RivalIndex } from './core/world';
import { Einzelspiel, FENSTER_KEY, browserSpeicher, ladeEinzel, uebernimm } from './einzel';
import type { GameApi } from './game';
import { Connection, attachRemote, hello, leave, watchConnection } from './net/client';
import { EINLADUNG_ANKER, einladungAus } from './net/einladung';
import type { LobbyMsg, ServerMsg } from './net/protocol';
import { loadPrefs, savePrefs, type Prefs } from './net/prefs';
import { WorldScene } from './scenes/WorldScene';
import { createChat } from './ui/chat';
import { showEinladungNoetig } from './ui/einladungScreen';
import { showOverlay } from './ui/overlay';
import { showStartScreen } from './ui/startScreen';
import { createUI } from './ui/ui';
import { showWaitingRoom } from './ui/waitingRoom';

type StateMsg = Extract<ServerMsg, { t: 'state' }>;

async function main(): Promise<void> {
  // Einladungslink in einem offenen Tab geöffnet: Er ändert nur den Anker, also neu laden
  window.addEventListener('hashchange', () => { if (location.hash.startsWith(EINLADUNG_ANKER)) location.reload(); });
  const ui = document.getElementById('app')!; // Bildschirme und Spieloberfläche; der Chat liegt daneben und bleibt
  ui.innerHTML = '<div class="loading">Karte von Maisach wird geladen …</div>';
  await document.fonts.load('22px "Patrick Hand"');
  const res = await fetch(import.meta.env.BASE_URL + 'map/maisach.json');
  if (!res.ok) throw new Error(`Karte konnte nicht geladen werden (HTTP ${res.status})`);
  const map = (await res.json()) as MapData;
  const prefs = loadPrefs();
  if (location.hash.startsWith(EINLADUNG_ANKER)) {
    const neu = einladungAus(location.hash) ?? location.hash.slice(EINLADUNG_ANKER.length); // auch verstümmelt: dann lehnt der Server ab
    if (neu !== prefs.einladung) {
      // Wer bisher mit dem gemeinsamen Passwort dabei war, behält Marke und Namen: So übernimmt der Server seinen Hof
      if (prefs.einladung) Object.assign(prefs, { token: null, name: '', camera: null });
      prefs.einladung = neu; // noch nicht speichern: Ein ungültiger Link soll eine gültige Einladung nicht überschreiben
    }
  }

  let conn: Connection;
  try {
    conn = await Connection.open();
  } catch {
    ui.replaceChildren();
    const box = document.createElement('div');
    box.className = 'loading';
    box.append('Server nicht erreichbar. ');
    const retry = document.createElement('button');
    retry.textContent = 'Erneut versuchen';
    retry.onclick = () => location.reload();
    box.append(retry);
    ui.append(box);
    return;
  }
  const chat = createChat(conn, document.getElementById('ui')!, prefs); // vor dem „hello“, damit der bisherige Chat ankommt

  // Lobby und Spielstand können vor dem Start eintreffen: sofort mitschreiben
  let lobby: LobbyMsg | null = null;
  const lobbyListeners = new Set<() => void>();
  conn.on('lobby', (m) => {
    lobby = m;
    for (const fn of [...lobbyListeners]) fn();
  });
  let firstState: StateMsg | null = null;
  const waitState = new Promise<StateMsg>((resolve) => {
    const off = conn.on('state', (m) => {
      firstState = m;
      off();
      resolve(m);
    });
  });
  // Anmelden
  let vorschlag = '';
  conn.on('eingeladen', (m) => { vorschlag = m.name; });
  conn.send(hello(prefs));
  const antwort = await conn.next('lobby', 'locked');
  if (location.hash.startsWith(EINLADUNG_ANKER)) history.replaceState(null, '', location.pathname + location.search); // raus aus Adresse und Verlauf
  if (antwort.t === 'locked') return showEinladungNoetig(ui, prefs.einladung !== '');
  if (lobby!.resume) prefs.name = lobby!.resume.name; // zweites Gerät
  savePrefs(prefs);

  // Ab der Anmeldung (auch schon auf dem Startbildschirm eines Rückkehrers): Schlusswertung und Verbindungsabbrüche anzeigen
  let watching = false;
  const watch = (): void => {
    if (watching) return;
    watching = true;
    watchConnection(conn, prefs);
  };
  if (lobby!.resume) watch();

  const onLobby = (fn: () => void): (() => void) => {
    lobbyListeners.add(fn);
    return () => lobbyListeners.delete(fn);
  };
  const einzel = ladeEinzel(map, browserSpeicher);
  let notice: string | null = null;
  let first: StateMsg | null = null;
  while (!first) {
    const choice = await showStartScreen(ui, map, () => lobby!, onLobby, {
      name: prefs.name || vorschlag, notice, modus: prefs.modus, einzel,
      setModus: (m) => { prefs.modus = m; savePrefs(prefs); },
    }, chat);
    if (choice.kind === 'einzel') {
      // Allein läuft alles im Browser: Der Server hat die Einladung geprüft und wird nicht mehr gebraucht
      conn.close();
      chat.remove();
      starteEinzel(ui, map, prefs, choice.hofId);
      return;
    }
    ui.innerHTML = '<div class="loading">Spiel wird vorbereitet …</div>';
    if (choice.kind === 'neu') {
      conn.send({ t: 'join', name: choice.name, hofId: choice.hofId });
      const r = await conn.next('joined', 'error');
      if (r.t === 'error') {
        notice = r.reason;
        prefs.name = choice.name;
        continue;
      }
      if (r.t === 'joined') {
        prefs.token = r.token;
        prefs.name = choice.name;
        prefs.camera = null;
        savePrefs(prefs);
      }
    }
    watch();
    if (lobby!.phase === 'warten') {
      await showWaitingRoom(ui, map, () => lobby!, onLobby, {
        setReady: (ready) => conn.send({ t: 'ready', ready }),
        setSpeed: (speed) => conn.send({ t: 'speed', speed }),
        leave: () => leave(conn, prefs),
      });
      ui.innerHTML = '<div class="loading">Spiel wird vorbereitet …</div>';
    }
    first = firstState ?? (await waitState);
  }

  const state: GameState = { ...first.you, settings: prefs.settings, camera: prefs.camera ?? first.you.camera };
  const rivals = new RivalIndex();
  rivals.set(first.rivals);
  const store = new GameStore(state, map, rivals);
  const fahrten = new Fahrten();
  fahrten.receive(first);
  attachRemote(store, rivals, conn, prefs, fahrten);

  const persist = () => {
    prefs.settings = store.state.settings;
    prefs.camera = store.state.camera;
    savePrefs(prefs);
  };
  zeigeSpiel(store, fahrten, (api) => {
    createUI(store, api, ui, { art: 'mehr', name: prefs.name, leave: () => leave(conn, prefs), endAll: () => conn.send({ t: 'endAll' }) });
  }, persist);
}

/** Karte und Fahrzeuge anzeigen; `onReady` baut die Oberfläche darüber auf, sobald die Karte steht. */
function zeigeSpiel(store: GameStore, fahrten: Fahrten, onReady: (api: GameApi) => void, persist: () => void): void {
  const scene = new WorldScene(store, fahrten, (api) => {
    onReady(api);
    if (import.meta.env.DEV) (window as any).maiSach = { store, api, scene, fahrten };
  }, persist);
  new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    backgroundColor: '#efe6cf',
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    scene: [scene],
  });
}

/** Einzelspieler: ein neues Spiel auf dem Hof `hofId` beginnen oder mit `null` den Spielstand fortsetzen. */
function starteEinzel(ui: HTMLElement, map: MapData, prefs: Prefs, hofId: string | null): void {
  ui.innerHTML = '<div class="loading">Spiel wird vorbereitet …</div>';
  const fenster = uebernimm(browserSpeicher);
  // Erst jetzt laden: Ein anderes Fenster kann bis eben gespeichert haben
  const state = hofId === null ? ladeEinzel(map, browserSpeicher) : createNewGame(map, hofId);
  if (typeof state === 'string') return location.reload();
  state.settings = prefs.settings;
  const fahrten = new Fahrten();
  const spiel = new Einzelspiel(map, state, fahrten, browserSpeicher, fenster);
  const { store } = spiel;

  let takt: number | undefined;
  let beendet = false;
  let fehlgeschlagen = false;
  /** Ein anderes Fenster spielt weiter: Hier steht die Zeit, und nichts wird mehr gespeichert. */
  const ende = (): void => {
    if (beendet) return;
    beendet = true;
    window.clearInterval(takt);
    showOverlay('Das Spiel wurde in einem anderen Fenster geöffnet.', { label: 'Neu laden', run: () => location.reload() });
  };
  const persist = (): void => {
    if (beendet) return;
    prefs.settings = store.state.settings;
    savePrefs(prefs);
    const ergebnis = spiel.speichern();
    if (ergebnis === 'abgeloest') return ende();
    if (ergebnis === 'fehler' && !fehlgeschlagen) store.emit('notice', 'Dein Spiel lässt sich nicht speichern: Der Speicher des Browsers ist voll oder gesperrt.');
    fehlgeschlagen = ergebnis === 'fehler';
  };
  window.addEventListener('storage', (e) => {
    if (e.key === FENSTER_KEY && e.newValue !== null && e.newValue !== fenster) ende();
  });

  zeigeSpiel(store, fahrten, (api) => {
    createUI(store, api, ui, { art: 'einzel', leave: () => location.reload() }); // gespeichert wird bei „pagehide“
    persist();
    if (beendet) return;
    let zuletzt = performance.now();
    takt = window.setInterval(() => {
      const jetzt = performance.now();
      spiel.tick((jetzt - zuletzt) / 1000);
      zuletzt = jetzt;
    }, MP.tickMs);
  }, persist);
}

main().catch((e) => {
  const box = document.createElement('div');
  box.className = 'loading';
  box.textContent = `Fehler: ${(e as Error).message}`;
  document.getElementById('ui')!.replaceChildren(box);
  console.error(e);
});
