/** Vorrat an Versuchen: `max` auf einmal, danach kommen `proSek` je Sekunde nach. */
export class Eimer {
  private stand: number;

  constructor(private readonly max: number, private readonly proSek: number, private zuletzt: number) {
    this.stand = max;
  }

  private fuellen(now: number): void {
    this.stand = Math.min(this.max, this.stand + ((now - this.zuletzt) / 1000) * this.proSek);
    this.zuletzt = now;
  }
  leer(now: number): boolean {
    this.fuellen(now);
    return this.stand < 1;
  }
  voll(now: number): boolean {
    this.fuellen(now);
    return this.stand >= this.max;
  }
  /** Einen Versuch verbrauchen; false, wenn keiner mehr da ist. */
  nimm(now: number): boolean {
    if (this.leer(now)) return false;
    this.stand--;
    return true;
  }
}

/** Ein Eimer je Schlüssel (Adresse des Besuchers). */
export class Bremse {
  private readonly eimer = new Map<string, Eimer>();

  constructor(private readonly max: number, private readonly proSek: number) {}

  leer(key: string, now: number): boolean {
    return this.eimer.get(key)?.leer(now) ?? false;
  }
  nimm(key: string, now: number): boolean {
    let e = this.eimer.get(key);
    if (!e) this.eimer.set(key, (e = new Eimer(this.max, this.proSek, now)));
    return e.nimm(now);
  }
  vergiss(key: string): void {
    this.eimer.delete(key);
  }
  /** Volle Eimer weglassen, damit die Liste nicht mit jeder fremden Adresse wächst. */
  aufraeumen(now: number): void {
    for (const [key, e] of this.eimer) if (e.voll(now)) this.eimer.delete(key);
  }
}
