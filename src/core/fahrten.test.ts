import { describe, expect, it } from 'vitest';
import { Fahrten, type FahrtenStand } from './fahrten';

const BILD_MS = 1000 / 60;
const stand = (zeit: number, x: number, y: number, weg: number[] = []): FahrtenStand => ({
  zeit,
  wege: weg.length ? { m1: weg } : {},
  you: { machines: [{ id: 'm1', x, y, heading: 0, job: null } as unknown as FahrtenStand['you']['machines'][number]] },
  rivals: [],
});

/**
 * Server (Takt 100 ms) und Bildschirm (60 fps): Nachrichten kommen unregelmäßig alle 230–320 ms.
 * `ort` liefert die Position zur Serverzeit, `ecken` sind zusätzliche Wegpunkte dazwischen.
 */
function abspielen(ms: number, ort: (t: number) => [number, number], ecken: number[] = []) {
  const fahrten = new Fahrten();
  const bilder: { t: number; x: number; y: number }[] = [];
  const pausen = [250, 230, 320, 270, 240, 310];
  let naechste = 250, k = 0, gesendet = 0;
  for (let t = 0; t <= ms; t += BILD_MS) {
    if (t >= naechste) {
      const zeit = Math.floor(naechste / 100) * 100;
      const zeiten = [...ecken.filter((e) => e > gesendet && e <= zeit)];
      for (let s = gesendet + 100; s <= zeit; s += 100) zeiten.push(s);
      zeiten.sort((a, b) => a - b);
      const [x, y] = ort(zeit);
      fahrten.receive(stand(zeit, x, y, zeiten.flatMap((s) => [s, ...ort(s), 0])));
      gesendet = zeit;
      naechste += pausen[k++ % pausen.length]!;
    }
    fahrten.update(BILD_MS / 1000);
    const l = fahrten.lage.get('m1');
    if (l) bilder.push({ t, x: l.x, y: l.y });
  }
  return bilder;
}

describe('Fahrten', () => {
  it('fährt trotz unregelmäßiger Nachrichten gleichmäßig', () => {
    const bilder = abspielen(6000, (t) => [(200 * t) / 1000, 0]);
    const schritte = bilder.slice(1).map((b, i) => ({ t: b.t, d: b.x - bilder[i]!.x })).filter((s) => s.t > 1000);
    expect(schritte.length).toBeGreaterThan(250);
    for (const s of schritte) {
      expect(s.d).toBeGreaterThan(3.0);
      expect(s.d).toBeLessThan(3.67);
    }
  });

  it('schneidet an Ecken nicht ab', () => {
    // 110 m nach Osten (Ecke bei 550 ms, zwischen zwei Takten), dann nach Süden
    const bilder = abspielen(3000, (t) => (t <= 550 ? [0.2 * t, 0] : [110, 0.2 * (t - 550)]), [550]);
    expect(bilder.some((b) => b.y > 50)).toBe(true);
    for (const b of bilder) expect(Math.min(Math.abs(b.y), Math.abs(b.x - 110))).toBeLessThan(0.2);
  });

  it('eine wartende Maschine fährt erst zu ihrer Abfahrtszeit los', () => {
    const fahrten = new Fahrten();
    const xs: { t: number; x: number }[] = [];
    let t = 200; // Nachricht mit „zeit“ kommt zum Zeitpunkt t = zeit an
    const bisZu = (ende: number) => {
      for (; t < ende; t += BILD_MS) {
        fahrten.update(BILD_MS / 1000);
        xs.push({ t, x: fahrten.lage.get('m1')!.x });
      }
    };
    for (let zeit = 200; zeit <= 2000; zeit += 200) {
      fahrten.receive(stand(zeit, 10, 10));
      bisZu(zeit + 200);
    }
    fahrten.receive(stand(2200, 50, 10, [2100, 30, 10, 0, 2200, 50, 10, 0]));
    bisZu(2900);
    const los = xs.find((p) => p.x > 10.01)!;
    // Abfahrt zur Serverzeit 2000, angezeigt rund 400 ms später
    expect(los.t).toBeGreaterThan(2350);
    expect(los.t).toBeLessThan(2500);
    expect(xs.at(-1)!.x).toBe(50);
  });

  it('beginnt neu, wenn die Serverzeit zurückspringt', () => {
    const fahrten = new Fahrten();
    fahrten.receive(stand(5000, 500, 0, [5000, 500, 0, 0]));
    fahrten.update(0.016);
    fahrten.receive(stand(100, 0, 0));
    fahrten.update(0.016);
    expect(fahrten.lage.get('m1')).toMatchObject({ x: 0, y: 0 });
  });
});
