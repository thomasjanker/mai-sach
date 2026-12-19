import { describe, expect, it } from 'vitest';
import { computeLanes } from './lanes';

const rect = [0, 0, 300, 0, 300, 100, 0, 100];

describe('computeLanes', () => {
  it('Rechteck: parallele Mäanderspuren entlang der langen Kante', () => {
    const { lanes, total } = computeLanes({ ring: rect, cx: 150, cy: 50 });
    expect(lanes.length / 4).toBe(7);
    expect(Math.abs(total - 7 * 300) / (7 * 300)).toBeLessThan(0.01);
    let prevDir = 0;
    for (let i = 0; i < lanes.length; i += 4) {
      expect(lanes[i + 1]).toBeCloseTo(lanes[i + 3]!, 6);
      const dir = Math.sign(lanes[i + 2]! - lanes[i]!);
      expect(dir).not.toBe(prevDir);
      prevDir = dir;
    }
  });
  it('Loch wird ausgespart', () => {
    const hole = [100, 30, 200, 30, 200, 70, 100, 70];
    const { lanes } = computeLanes({ ring: rect, holes: [hole], cx: 150, cy: 50 });
    for (let i = 0; i < lanes.length; i += 4) {
      const y = lanes[i + 1]!;
      if (y <= 30 || y >= 70) continue;
      const lo = Math.min(lanes[i]!, lanes[i + 2]!), hi = Math.max(lanes[i]!, lanes[i + 2]!);
      expect(hi <= 100.001 || lo >= 199.999).toBe(true);
    }
  });
  it('entartetes Polygon liefert ein 10-m-Segment', () => {
    const { lanes, total } = computeLanes({ ring: [0, 0, 1, 0, 0, 1], cx: 0.3, cy: 0.3 });
    expect(lanes.length).toBe(4);
    expect(total).toBe(10);
    expect(Math.hypot(lanes[2]! - lanes[0]!, lanes[3]! - lanes[1]!)).toBeCloseTo(10, 6);
  });
});
