import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Einladungen, leseEinladungen } from './einladungen';

const A = 'A'.repeat(43);
const B = 'b'.repeat(43);
const C = 'c_-9'.repeat(8);

describe('Liste lesen', () => {
  it('Link, bloßer Code, Name mit Leerzeichen oder ohne, Kommentare, Windows-Zeilen', () => {
    const { namen, fehler } = leseEinladungen([
      '# Kommentar',
      `https://maisacher-leben.de/#einladung=${A}  Oma Erna`,
      '',
      `${B}\tFabian`,
      `  ${C}`,
    ].join('\r\n'));
    expect([...namen]).toEqual([[A, 'Oma Erna'], [B, 'Fabian'], [C, '']]);
    expect(fehler).toEqual([]);
  });
  it('zu kurzer Code wird mit Zeilennummer gemeldet, langer Name gekürzt', () => {
    const { namen, fehler } = leseEinladungen(`# x\n${'a'.repeat(31)} Kurz\n${A} ${'n'.repeat(25)}`);
    expect(fehler).toEqual([2]);
    expect([...namen]).toEqual([[A, 'n'.repeat(20)]]);
  });
});

describe('Datei auf dem Server', () => {
  let ordner: string;
  let datei: string;
  beforeEach(() => {
    ordner = mkdtempSync(join(tmpdir(), 'einladungen-'));
    datei = join(ordner, 'einladungen.txt');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(ordner, { recursive: true, force: true });
  });

  it('Änderungen gelten sofort; fehlt die Datei, gilt die letzte Liste', () => {
    const e = new Einladungen(datei);
    expect(e.name(A)).toBeNull();
    writeFileSync(datei, `${A} Anna\n${B} Bernd\n`);
    expect(e.name(A)).toBe('Anna');
    writeFileSync(datei, `${B} Bernd\n`);
    expect(e.name(A)).toBeNull();
    rmSync(datei);
    expect(e.name(B)).toBe('Bernd');
    expect(e.name(undefined)).toBeNull();
    expect(e.name({})).toBeNull();
  });
  it('protokolliert keine Codes und meldet die fehlende Datei nur einmal', () => {
    const e = new Einladungen(datei);
    e.name(A);
    e.name(A);
    expect(console.error).toHaveBeenCalledTimes(1);
    writeFileSync(datei, `${A} Anna\nkaputt\n`);
    e.name(A);
    const protokoll = JSON.stringify([vi.mocked(console.log).mock.calls, vi.mocked(console.error).mock.calls]);
    expect(protokoll).toContain('Zeile 2 ohne gültigen Link');
    expect(protokoll).not.toContain(A);
  });
});
