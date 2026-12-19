import Phaser from 'phaser';
import type { SfxName } from '../game';
import type { GameStore } from '../core/store';

export const AUDIO_FILES: Record<string, string> = {
  musik_klavier: 'audio/musik_klavier.ogg',
  musik_licht: 'audio/musik_licht.mp3',
  maschine: 'audio/maschine.mp3',
  click: 'audio/click.ogg',
  select: 'audio/select.ogg',
  confirm: 'audio/confirm.ogg',
  error: 'audio/error.ogg',
  post: 'audio/post.ogg',
};

const PLAYLIST = ['musik_klavier', 'musik_licht'];

export class AudioManager {
  private music: Phaser.Sound.BaseSound | null = null;
  private track = 0;
  private machine: Phaser.Sound.BaseSound | null = null;
  private lastMailId: number;

  constructor(private scene: Phaser.Scene, private store: GameStore) {
    this.lastMailId = store.state.nextMailId;
    const sound = scene.sound;
    store.on('settings', () => this.sync());
    store.on('mail', () => {
      if (store.state.nextMailId !== this.lastMailId) {
        this.lastMailId = store.state.nextMailId;
        this.sfx('post');
      }
    });
    if (sound.locked) sound.once('unlocked', () => this.sync());
    this.sync();
  }

  sfx(name: SfxName): void {
    if (!this.store.state.settings.sfx || this.scene.sound.locked) return;
    this.scene.sound.play(name, { volume: 0.5 });
  }

  private sync(): void {
    const s = this.store.state.settings;
    const sound = this.scene.sound;
    if (sound.locked) return;
    // Musik
    if (s.music) {
      if (!this.music) this.startTrack();
      else (this.music as Phaser.Sound.WebAudioSound).setVolume(s.musicVolume);
    } else if (this.music) {
      this.music.destroy();
      this.music = null;
    }
    // Maschinengeräusch
    if (s.machineSounds) {
      if (!this.machine) {
        this.machine = sound.add('maschine', { loop: true, volume: 0 });
        this.machine.play();
      }
    } else if (this.machine) {
      this.machine.destroy();
      this.machine = null;
    }
  }

  private startTrack(): void {
    const key = PLAYLIST[this.track % PLAYLIST.length]!;
    const snd = this.scene.sound.add(key, { volume: this.store.state.settings.musicVolume });
    snd.once('complete', () => {
      snd.destroy();
      if (this.music === snd) {
        this.music = null;
        this.track++;
        if (this.store.state.settings.music) this.startTrack();
      }
    });
    this.music = snd;
    snd.play();
  }

  /** Pro Frame: Lautstärke des Motorgeräuschs nach Abstand zur Kameramitte. */
  update(): void {
    const m = this.machine as Phaser.Sound.WebAudioSound | null;
    if (!m) return;
    const st = this.store.state;
    const cam = this.scene.cameras.main;
    const cx = cam.scrollX + cam.width / 2, cy = cam.scrollY + cam.height / 2;
    let best = Infinity;
    let working = false;
    for (const mc of st.machines) {
      if (mc.status === 'bereit') continue;
      const d = Math.hypot(mc.x - cx, mc.y - cy);
      if (d < best) {
        best = d;
        working = mc.status === 'arbeit';
      }
    }
    let vol = 0;
    if (best < Infinity && st.speed > 0) {
      vol = 0.25 * Math.max(0, 1 - best / 600);
      if (cam.zoom < 0.5) vol *= 0.3;
    }
    m.setVolume(vol);
    m.setRate(working ? 1.0 : 0.85);
  }
}
