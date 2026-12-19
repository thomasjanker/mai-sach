import type { Rect } from './render/spatialIndex';

export type SfxName = 'click' | 'select' | 'confirm' | 'error' | 'post';

/** Brücke zwischen Phaser-Szene und DOM-Oberfläche. */
export interface GameApi {
  l0Canvas: HTMLCanvasElement;
  minZoom(): number;
  maxZoom: number;
  centerOn(x: number, y: number, zoom?: number): void;
  zoomBy(factor: number): void;
  /** Kamera auf ein Feld richten und es auswählen. */
  showField(id: string): void;
  getView(): Rect;
  playSfx(name: SfxName): void;
  /** Wird von der UI gesetzt: Aktions-Popup für Maschine → Feld an Bildschirmposition. */
  /** Wird von der UI gesetzt: Rathaus auf der Karte angeklickt. */
  openTownhall: (() => void) | null;
  onActionRequest: ((machineId: string, fieldId: string, clientX: number, clientY: number) => void) | null;
}
