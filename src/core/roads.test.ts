import { describe, expect, it } from 'vitest';
import { RoadGraph } from './roads';

// A(0,0) B(100,0) C(50,60) | D(500,500) E(600,500)
const g = new RoadGraph({
  nodes: [0, 0, 100, 0, 50, 60, 500, 500, 600, 500],
  edges: [0, 1, 0, 2, 2, 1, 3, 4],
});

describe('RoadGraph', () => {
  it('wählt den kürzeren Weg', () => {
    expect(g.findPath(0, 1)).toEqual([0, 0, 100, 0]);
  });
  it('nimmt Umweg, wenn kein Direktweg', () => {
    const g2 = new RoadGraph({ nodes: [0, 0, 100, 0, 50, 60], edges: [0, 2, 2, 1] });
    expect(g2.findPath(0, 1)).toEqual([0, 0, 50, 60, 100, 0]);
  });
  it('getrennte Komponente → null', () => {
    expect(g.findPath(0, 3)).toBeNull();
  });
  it('from === to', () => {
    expect(g.findPath(2, 2)).toEqual([50, 60]);
  });
  it('nearestNode findet auch entfernte Knoten', () => {
    expect(g.nearestNode(10, 5)).toBe(0);
    expect(g.nearestNode(580, 520)).toBe(4);
    expect(g.nearestNode(-5000, 3000)).toBe(0);
  });
});
