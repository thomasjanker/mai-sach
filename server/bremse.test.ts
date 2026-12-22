import { describe, expect, it } from 'vitest';
import { Bremse } from './bremse';

describe('Bremse', () => {
  it('erlaubt den Vorrat auf einmal, danach nur im Takt, je Schlüssel getrennt', () => {
    const b = new Bremse(5, 1 / 120);
    for (let i = 0; i < 5; i++) expect(b.nimm('a', 0)).toBe(true);
    expect(b.leer('a', 0)).toBe(true);
    expect(b.nimm('a', 119_000)).toBe(false);
    expect(b.nimm('a', 120_001)).toBe(true);
    expect(b.nimm('a', 120_002)).toBe(false);
    expect(b.leer('b', 0)).toBe(false);
  });
  it('Aufräumen vergisst nur Schlüssel mit vollem Vorrat', () => {
    const b = new Bremse(1, 1);
    b.nimm('a', 0);
    b.aufraeumen(500);
    expect(b.leer('a', 500)).toBe(true);
    b.aufraeumen(1000);
    expect(b.leer('a', 1000)).toBe(false);
  });
});
