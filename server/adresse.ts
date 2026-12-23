/**
 * Anschluss zu einer IP-Adresse, als Schlüssel für die Grenzen je Besucher. Bei IPv6 bekommt jeder Anschluss ein ganzes
 * /64-Netz; zählte jede Adresse einzeln, ließen sich die Grenzen durch ständiges Wechseln umgehen.
 */
export function anschluss(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [kopf = '', ende] = ip.split('::');
  const teile = (s: string): string[] => (s ? s.split(':') : []);
  const vorn = teile(kopf);
  const hinten = teile(ende ?? '');
  const alle = ende === undefined ? vorn : [...vorn, ...Array<string>(Math.max(0, 8 - vorn.length - hinten.length)).fill('0'), ...hinten];
  return `${alle.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '').toLowerCase()).join(':')}::/64`;
}
