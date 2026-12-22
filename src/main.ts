import '@fontsource/patrick-hand';
import Phaser from 'phaser';
import './ui/ui.css';
import { Fahrten } from './core/fahrten';
import type { MapData } from './core/mapTypes';
import { GameStore } from './core/store';
import type { GameState } from './core/types';
import { RivalIndex } from './core/world';
import { Connection, attachRemote, hello, leave, watchConnection } from './net/client';
import type { LobbyMsg, ServerMsg } from './net/protocol';
import { loadPrefs, savePrefs } from './net/prefs';
import { WorldScene } from './scenes/WorldScene';
import { createChat } from './ui/chat';
import { askPassword } from './ui/passwordScreen';
import { showStartScreen } from './ui/startScreen';
import { createUI } from './ui/ui';
import { showWaitingRoom } from './ui/waitingRoom';

type StateMsg = Extract<ServerMsg, { t: 'state' }>;

async function main(): Promise<void> {
  const ui = document.getElementById('app')!; // Bildschirme und Spieloberfläche; der Chat liegt daneben und bleibt
  ui.innerHTML = '<div class="loading">Karte von Maisach wird geladen …</div>';
  await document.fonts.load('22px "Patrick Hand"');
  const res = await fetch(import.meta.env.BASE_URL + 'map/maisach.json');
  if (!res.ok) throw new Error(`Karte konnte nicht geladen werden (HTTP ${res.status})`);
  const map = (await res.json()) as MapData;
  const prefs = loadPrefs();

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
  // Anmelden; verlangt der Server ein Spiel-Passwort, so lange fragen, bis es stimmt
  conn.send(hello(prefs));
  let fehler = prefs.pass ? 'Das Passwort stimmt nicht' : null;
  for (let m = await conn.next('lobby', 'locked'); m.t === 'locked'; m = await conn.next('lobby', 'locked')) {
    prefs.pass = await askPassword(ui, m.gesperrt ? 'Zu viele falsche Passwörter. Bitte warte ein paar Minuten.' : fehler);
    fehler = 'Das Passwort stimmt nicht';
    await conn.reopen().catch(() => location.reload()); // die Verbindung kann beim Warten abgerissen sein
    conn.send(hello(prefs));
  }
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
  let notice: string | null = null;
  let first: StateMsg | null = null;
  while (!first) {
    const choice = await showStartScreen(ui, map, () => lobby!, onLobby, { name: prefs.name, notice }, chat);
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
  const scene = new WorldScene(store, fahrten, (api) => {
    createUI(store, api, ui, { name: prefs.name, leave: () => leave(conn, prefs), endAll: () => conn.send({ t: 'endAll' }) });
    if (import.meta.env.DEV) (window as any).maiSach = { store, api, scene, conn, fahrten };
  }, persist);
  new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    backgroundColor: '#efe6cf',
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    scene: [scene],
  });
}

main().catch((e) => {
  const box = document.createElement('div');
  box.className = 'loading';
  box.textContent = `Fehler: ${(e as Error).message}`;
  document.getElementById('ui')!.replaceChildren(box);
  console.error(e);
});
