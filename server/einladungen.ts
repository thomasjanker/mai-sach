import { readFileSync, statSync } from 'node:fs';
import { einladungAus } from '../src/net/einladung';

/** Eine Einladung je Zeile: Link (oder bloßer Code), Leerraum, Name. `fehler`: Nummern der Zeilen ohne gültigen Code. */
export function leseEinladungen(text: string): { namen: Map<string, string>; fehler: number[] } {
  const namen = new Map<string, string>();
  const fehler: number[] = [];
  text.split('\n').forEach((roh, i) => {
    const zeile = roh.trim();
    if (!zeile || zeile.startsWith('#')) return;
    const link = zeile.split(/\s/, 1)[0]!;
    const code = einladungAus(link);
    if (code) namen.set(code, zeile.slice(link.length).trim().slice(0, 20).trim()); // das Spiel erlaubt 20 Zeichen
    else fehler.push(i + 1);
  });
  return { namen, fehler };
}

/** Die Liste auf dem Server; Änderungen an der Datei gelten ohne Neustart. */
export class Einladungen {
  private namen = new Map<string, string>();
  private stand = '';
  private gestoert: string | null = null;

  constructor(private readonly datei: string) {
    this.lies();
  }

  /** Name zur Einladung; null, wenn sie nicht gilt. */
  name(code: unknown): string | null {
    this.lies();
    return typeof code === 'string' ? this.namen.get(code) ?? null : null;
  }

  private lies(): void {
    try {
      const s = statSync(this.datei);
      const stand = `${s.mtimeMs}/${s.size}/${s.ino}`;
      if (stand !== this.stand) {
        const { namen, fehler } = leseEinladungen(readFileSync(this.datei, 'utf8'));
        this.namen = namen;
        this.stand = stand;
        // Niemals Codes protokollieren
        console.log(`Einladungen: ${namen.size} gültig${fehler.length ? `, Zeile ${fehler.join(', ')} ohne gültigen Link` : ''}`);
      }
      this.gestoert = null;
    } catch (err) {
      // Editoren ersetzen Dateien kurzzeitig: Die zuletzt gelesene Liste gilt weiter
      const grund = (err as NodeJS.ErrnoException).code ?? 'unbekannt';
      if (grund !== this.gestoert) console.error(`Einladungen nicht lesbar: ${this.datei} (${grund})`);
      this.gestoert = grund;
    }
  }
}
