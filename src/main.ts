import '@fontsource/patrick-hand';
import Phaser from 'phaser';
import './ui/ui.css';
import { createNewGame } from './core/newGame';
import type { MapData } from './core/mapTypes';
import { load, save } from './core/save';
import { GameStore } from './core/store';
import { WorldScene } from './scenes/WorldScene';
import { showStartScreen } from './ui/startScreen';
import { createUI } from './ui/ui';

async function main(): Promise<void> {
  const ui = document.getElementById('ui')!;
  ui.innerHTML = '<div class="loading">Karte von Maisach wird geladen …</div>';
  await document.fonts.load('22px "Patrick Hand"');
  const res = await fetch(import.meta.env.BASE_URL + 'map/maisach.json');
  if (!res.ok) throw new Error(`Karte konnte nicht geladen werden (HTTP ${res.status})`);
  const map = (await res.json()) as MapData;
  const saved = load(map);
  const choice = await showStartScreen(ui, saved, map);
  ui.innerHTML = '<div class="loading">Spiel wird vorbereitet …</div>';
  const state = choice.kind === 'weiter' && saved ? saved : createNewGame(map, choice.kind === 'neu' ? choice.hofId : undefined);
  if (state !== saved) save(state); // alter Spielstand ist ab jetzt ersetzt
  const store = new GameStore(state, map);

  const scene = new WorldScene(store, (api) => {
    createUI(store, api, ui);
    if (import.meta.env.DEV) (window as any).maiSach = { store, api, scene };
  });
  new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    backgroundColor: '#efe6cf',
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    scene: [scene],
  });
}

main().catch((e) => {
  document.getElementById('ui')!.innerHTML = `<div class="loading">Fehler: ${(e as Error).message}</div>`;
  console.error(e);
});
