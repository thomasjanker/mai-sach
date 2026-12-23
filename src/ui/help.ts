import {
  BETRIEB_PRICE, BIOGAS, BUYERS, BUYER_KINDS, CHAT, CROPS, CROP_IDS, DISPO_LIMIT, ENERGIE, FUEL_PRICE_PER_L, TANKSTELLE,
  GASTSTAETTE, GEMUESEHOF, GOODS, GOOD_IDS, GRAS, HOLZBETRIEB, MACHINES, MACHINE_IDS, MP, OBSTHOF, PFERDEHOF, PRODUKT_QUELLE, RAW_GOOD_IDS, RENT_PER_HA_YEAR,
  SUPERMARKT, VERKAUF, produkteVon, type ActionId, type BuyerKind, type CropId, type GoodId, type MachineTypeId, type VerkaufKind,
} from '../config/balance';
import { isVerkauf } from '../core/betriebe';
import { harvestAction, maschineFuer } from '../core/fields';
import { abnehmerArten, formatEuro, formatEuroL } from '../core/format';
import { spriteImage } from '../render/sprites';
import { el, svgNode } from './dom';
import { ACTION_LABEL, betriebInfo, machinePreview } from './labels';

const section = (title: string, ...items: (string | Node)[]): HTMLElement =>
  el('section', { class: 'help-section' }, el('h3', {}, title), ...items);
const p = (text: string): HTMLElement => el('p', {}, text);
const list = (...items: string[]): HTMLElement => el('ul', {}, ...items.map((t) => el('li', {}, t)));
const table = (head: string[], rows: (string | Node)[][]): HTMLElement =>
  el('table', { class: 'prices' },
    el('tr', {}, ...head.map((h) => el('th', {}, h))),
    ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c)))));

const ct = (euro: number): string => `${(euro * 100).toFixed(0)} ct`;

/** Ein Zufluss oder Abfluss: Kasten am Rand, Beschriftung und Maschinen über dem Pfeil. */
interface Zweig { box: string; label: string; schritte?: [MachineTypeId, string][] }

function svgText(parent: SVGElement, x: number, y: number, label: string, size: number, fill = '#4a3b28'): void {
  const t = svgNode('text', { x, y, 'font-size': size, fill, 'text-anchor': 'middle' });
  t.textContent = label;
  parent.appendChild(t);
}
function svgBox(parent: SVGElement, x: number, y: number, w: number, h: number, stroke = '#8a7550'): void {
  parent.appendChild(svgNode('rect', { x, y, width: w, height: h, rx: 8, fill: '#fbf6ea', stroke, 'stroke-width': 2 }));
}

/** Bild einer Warenkette: links, was ankommt, in der Mitte der Betrieb, rechts, was daraus wird. */
function flussbild(name: string, sub: string, rein: Zweig[], raus: Zweig[]): SVGSVGElement {
  const H = 96 * Math.max(rein.length, raus.length);
  const svg = svgNode('svg', { viewBox: `0 0 900 ${H + 8}`, class: 'chains', role: 'img', 'aria-label': `Warenkette ${name}` });
  const text = (x: number, y: number, label: string, size: number, fill?: string) => svgText(svg, x, y, label, size, fill);
  const box = (x: number, y: number, w: number, h: number) => svgBox(svg, x, y, w, h);
  /** Die Zweige einer Seite: Kasten bei x, daneben der Pfeil von x1 nach x2. */
  const seite = (zweige: Zweig[], x: number, w: number, x1: number, x2: number) => zweige.forEach((z, i) => {
    const c = 4 + (H * (i + 0.5)) / zweige.length;
    const mitte = (x1 + x2) / 2;
    const schritte = z.schritte ?? [];
    box(x, c - 14, w, 52);
    text(x + w / 2, c + 19, z.box, 20);
    text(mitte, schritte.length ? c - 36 : c + 2, z.label, 16);
    svg.appendChild(svgNode('line', { x1, y1: c + 12, x2: x2 - 6, y2: c + 12, stroke: '#4a3b28', 'stroke-width': 2 }));
    svg.appendChild(svgNode('path', { d: `M${x2 - 8} ${c + 7}L${x2} ${c + 12}L${x2 - 8} ${c + 17}Z`, fill: '#4a3b28' }));
    schritte.forEach(([id, verb], j) => {
      const sx = mitte + (j - (schritte.length - 1) / 2) * 72;
      const bild = spriteImage(MACHINES[id].sprite);
      const height = (56 * bild.h) / bild.w;
      svg.appendChild(svgNode('image', { href: bild.url, x: sx - 28, y: c - 10 - height / 2, width: 56, height }));
      text(sx, c + 30, verb, 14, '#8a7d68');
    });
  });
  box(402, 4, 170, H);
  text(487, H / 2 - 1, name, 20);
  text(487, H / 2 + 24, sub, 14, '#8a7d68');
  seite(rein, 10, 150, 162, 398);
  seite(raus, 722, 168, 574, 718);
  return svg;
}

/** Der Geldkreislauf: ausgeben, ernten, liefern und im Betrieb wieder zu Geld machen. */
function kreislaufbild(): SVGSVGElement {
  const svg = svgNode('svg', { viewBox: '0 0 900 216', class: 'chains', role: 'img', 'aria-label': 'Geldkreislauf' });
  const kaesten: [name: string, sub: string, x: number, y: number, w: number, h: number, stroke?: string][] = [
    ['Geld', 'dein Konto', 10, 80, 130, 56, '#5aa845'],
    ['Pacht, Saatgut, Maschinen', 'Geld ausgeben', 150, 6, 280, 52],
    ['Säen und ernten', 'mit deinen Maschinen', 490, 6, 190, 52],
    ['Lager am Hof', 'Ware wartet hier', 720, 80, 170, 56],
    ['Lieferwagen', 'bringt sie zum Betrieb', 490, 158, 190, 52],
    ['Betrieb', 'fremd: Geld sofort · eigen: Produkt verkaufen', 150, 158, 280, 52],
  ];
  for (const [name, sub, x, y, w, h, stroke] of kaesten) {
    svgBox(svg, x, y, w, h, stroke);
    svgText(svg, x + w / 2, y + h / 2 - 2, name, 18);
    svgText(svg, x + w / 2, y + h / 2 + 16, sub, 13, '#8a7d68');
  }
  const pfeile: [linie: string, spitze: string][] = [
    ['M75 80V32H144', 'M142 27L150 32L142 37Z'],
    ['M430 32H484', 'M482 27L490 32L482 37Z'],
    ['M680 32H805V74', 'M800 72L805 80L810 72Z'],
    ['M805 136V184H686', 'M688 179L680 184L688 189Z'],
    ['M490 184H436', 'M438 179L430 184L438 189Z'],
    ['M150 184H75V142', 'M70 144L75 136L80 144Z'],
  ];
  for (const [linie, spitze] of pfeile) {
    svg.append(
      svgNode('path', { d: linie, fill: 'none', stroke: '#4a3b28', 'stroke-width': 2 }),
      svgNode('path', { d: spitze, fill: '#4a3b28' }));
  }
  return svg;
}

const priced = (g: GoodId, euro: number = GOODS[g].pricePerT): string => `${GOODS[g].name} ${formatEuro(euro)}/t`;
const perKwh = (euro: number): string => `${ct(euro)}/kWh`;
const LIEFERN: [MachineTypeId, string] = ['lieferwagen', 'liefern'];

/** Woher eine Ware kommt, die ein Betrieb annimmt. */
function zufluss(good: GoodId): Zweig {
  const quelle = PRODUKT_QUELLE[good];
  if (quelle) return { box: BUYERS[quelle].name, label: priced(good), schritte: [LIEFERN] };
  if (good === 'heu') return { box: 'Wiese', label: priced(good), schritte: [['traktor_maehwerk', 'mähen'], LIEFERN] };
  if (good === 'holz') return { box: 'Wald', label: priced(good), schritte: [['harvester', 'abholzen'], ['harvester', 'liefern']] };
  const ernte = harvestAction(good as CropId); // alle übrigen Waren sind Feldfrüchte
  return { box: 'Acker', label: priced(good), schritte: [['traktor_saat', 'säen'], [maschineFuer(ernte), ACTION_LABEL[ernte].toLowerCase()], LIEFERN] };
}

/** Was in einem Betrieb dieser Art aus der Ware wird und wer am Ende bezahlt. */
function abfluesse(kind: BuyerKind): Zweig[] {
  if (isVerkauf(kind)) {
    const box = kind === 'gaststaette' ? 'Gäste' : 'Kunden';
    return BUYERS[kind].goods.map((g) => ({ box, label: priced(g, VERKAUF[kind].guestPricePerT[g]!) }));
  }
  if (kind === 'biogas') return [{ box: 'Gasnetz', label: `Biogas ${perKwh(BIOGAS.gasPricePerKwh)}` }];
  if (kind === 'holzbetrieb') return Object.values(HOLZBETRIEB.produkte).map((h) => ({ box: 'Kunden', label: `${h.name} ${formatEuro(h.pricePerT)}/t` }));
  if (kind === 'pferdehof') return [{ box: 'Reitschüler', label: `Reiten ${formatEuro(PFERDEHOF.pricePerT)}/t Heu` }];
  if (kind === 'gemuesehof') return [{ box: 'Kunden', label: `Hofladen ${formatEuro(GEMUESEHOF.pricePerT)}/t` }];
  const raus: Zweig[] = produkteVon(kind).flatMap((g) =>
    BUYER_KINDS.filter((k) => BUYERS[k].goods.includes(g)).map((k) => ({ box: BUYERS[k].name, label: priced(g), schritte: [LIEFERN] })));
  if (kind === 'obsthof') raus.push({ box: 'Kunden', label: `ab Hof ${formatEuro(OBSTHOF.pricePerT)}/t` });
  return raus;
}

/** Zeilen von oben nach unten: erst Betriebe, die selbst an Kunden verkaufen, dann die, deren Produkte in Läden gehen. */
const FLUSS_BETRIEBE: Exclude<BuyerKind, VerkaufKind>[] = ['pferdehof', 'holzbetrieb', 'biogas', 'gemuesehof', 'baeckerei', 'brauerei', 'viehzucht', 'obsthof'];
/** Läden und die Mitte ihres Kastens. */
const FLUSS_LAEDEN: [VerkaufKind, number][] = [['supermarkt', 254], ['gaststaette', 346], ['metzger', 430], ['getraenkemarkt', 506]];

/** Was ein Betrieb ohne Umweg über einen Laden verkauft: Name und Preis. */
function direktverkauf(kind: BuyerKind): [string, string] {
  if (kind === 'pferdehof') return ['Reitstunden', `${formatEuro(PFERDEHOF.pricePerT)}/t Heu`];
  if (kind === 'biogas') return ['Biogas', perKwh(BIOGAS.gasPricePerKwh)];
  if (kind === 'holzbetrieb') {
    const h = Object.values(HOLZBETRIEB.produkte);
    return [h.map((p) => p.name).join(', '), h.map((p) => `${formatEuro(p.pricePerT)}/t`).join(', ')];
  }
  return ['Hofladen', `${formatEuro(GEMUESEHOF.pricePerT)}/t`];
}

/** Bild aller Warenwege: Rohstoff, Betrieb, Produkt, Laden. Zeigen auf einen Kasten hebt seine Kette hervor. */
function warenfluss(): SVGSVGElement {
  const svg = svgNode('svg', { viewBox: '0 0 960 540', class: 'chains fluss', role: 'img', 'aria-label': 'Warenfluss vom Rohstoff bis zum Laden' });
  // Kästen nach den Linien anhängen, damit sie oben liegen.
  const linienEbene = svgNode('g', {});
  const kastenEbene = svgNode('g', {});
  svg.append(linienEbene, kastenEbene);
  svgText(svg, 103, 16, 'Rohstoff (Preis beim Abnehmer)', 13, '#8a7d68');
  svgText(svg, 325, 16, 'Betrieb (Kaufpreis)', 13, '#8a7d68');
  svgText(svg, 552, 16, 'Produkt (Preis)', 13, '#8a7d68');
  svgText(svg, 871, 16, 'Laden (Kaufpreis)', 13, '#8a7d68');

  const knoten = new Map<string, SVGGElement>();
  const linien: { von: string; nach: string; g: SVGGElement }[] = [];
  /** Kasten um die Höhe `mitte`; grüner Rand, wo Kunden zahlen. */
  const kasten = (k: string, x: number, mitte: number, w: number, h: number, name: string, sub: string, kunden = false, textX = x + w / 2): SVGGElement => {
    const g = svgNode('g', { class: 'knoten', 'data-k': k });
    svgBox(g, x, mitte - h / 2, w, h, kunden ? '#5aa845' : undefined);
    svgText(g, textX, mitte - 2, name, 18);
    svgText(g, textX, mitte + 14, sub, 13, '#8a7d68');
    kastenEbene.appendChild(g);
    knoten.set(k, g);
    return g;
  };
  // Der dunkle Rand unter der Warenfarbe hält auch die fast weiße Milch sichtbar.
  const linie = (von: string, nach: string, d: string, farbe: string): void => {
    const g = svgNode('g', { class: 'linie' });
    g.append(
      svgNode('path', { d, fill: 'none', stroke: '#4a3b28', 'stroke-width': 5 }),
      svgNode('path', { d, fill: 'none', stroke: farbe, 'stroke-width': 3 }));
    linienEbene.appendChild(g);
    linien.push({ von, nach, g });
  };

  /** Was in Läden gehen kann, von oben nach unten; `anlauf` ist der Weg eines Rohstoffs am Betrieb vorbei. */
  const ausgaenge: { k: string; good: GoodId; y: number; anlauf?: string }[] = [];
  let oben = 30;
  for (const kind of FLUSS_BETRIEBE) {
    const produkte = produkteVon(kind);
    const n = Math.max(1, produkte.length);
    const mitte = oben + 20 + ((n - 1) * 56) / 2;
    const good: GoodId | undefined = BUYERS[kind].goods[0];
    const roh = good ? `roh:${good}` : 'roh:obst';
    const rohFarbe = GOODS[good ?? 'saft'].color;
    if (good) {
      const g = kasten(roh, 8, mitte, 190, 40, GOODS[good].name, `${formatEuro(GOODS[good].pricePerT)}/t`, false, 128);
      const maschine = good === 'heu' ? 'traktor_maehwerk' : good === 'holz' ? 'harvester' : maschineFuer(harvestAction(good as CropId));
      g.appendChild(svgNode('image', { href: spriteImage(MACHINES[maschine].sprite).url, x: 14, y: mitte - 17, width: 48, height: 34 }));
      if (FLUSS_LAEDEN.some(([laden]) => BUYERS[laden].goods.includes(good))) {
        const unten = mitte + 28;
        ausgaenge.push({ k: roh, good, y: unten, anlauf: `M198 ${mitte + 12} C224 ${mitte + 12} 224 ${unten} 250 ${unten} H652` });
      }
    } else kasten(roh, 8, mitte, 190, 40, 'Obst', 'wächst von selbst');
    const betrieb = `b:${kind}`;
    kasten(betrieb, 250, mitte, 150, 40, BUYERS[kind].name, formatEuro(BETRIEB_PRICE[kind]));
    linie(roh, betrieb, `M198 ${mitte}H250`, rohFarbe);
    if (!produkte.length) {
      const [name, sub] = direktverkauf(kind);
      kasten(`d:${kind}`, 452, mitte, 200, 40, name, sub, true);
      linie(betrieb, `d:${kind}`, `M400 ${mitte}H452`, rohFarbe);
    }
    produkte.forEach((ware, i) => {
      const y = oben + 20 + i * 56;
      const abHof = kind === 'obsthof' ? `, ab Hof ${formatEuro(OBSTHOF.pricePerT)}/t` : '';
      kasten(`p:${ware}`, 452, y, 200, 40, GOODS[ware].name, `${formatEuro(GOODS[ware].pricePerT)}/t${abHof}`, !!abHof);
      linie(betrieb, `p:${ware}`, `M400 ${mitte}C426 ${mitte} 426 ${y} 452 ${y}`, GOODS[ware].color);
      ausgaenge.push({ k: `p:${ware}`, good: ware, y });
    });
    oben += n * 56;
  }
  for (const [laden, mitte] of FLUSS_LAEDEN) {
    const n = BUYERS[laden].goods.length;
    kasten(`b:${laden}`, 790, mitte, 162, Math.max(44, 12 * n + 16), BUYERS[laden].name, formatEuro(BETRIEB_PRICE[laden]), true);
    ausgaenge.filter((a) => BUYERS[laden].goods.includes(a.good)).forEach((a, j) => {
      const ziele = FLUSS_LAEDEN.filter(([k]) => BUYERS[k].goods.includes(a.good));
      const i = ziele.findIndex(([k]) => k === laden);
      const yA = a.anlauf ? a.y : a.y + (i - (ziele.length - 1) / 2) * 8;
      const yE = mitte + (j - (n - 1) / 2) * 12;
      linie(a.k, `b:${laden}`, `${a.anlauf ?? `M652 ${yA}`} C721 ${yA} 721 ${yE} 790 ${yE}`, GOODS[a.good].color);
    });
  }

  /** Alles, was vor und nach einem Kasten in seiner Kette liegt. */
  const kette = (start: string): Set<string> => {
    const an = new Set([start]);
    const lauf = (k: string, a: 'von' | 'nach', b: 'von' | 'nach'): void =>
      linien.forEach((l) => { if (l[a] === k) { an.add(l[b]); lauf(l[b], a, b); } });
    lauf(start, 'von', 'nach');
    lauf(start, 'nach', 'von');
    return an;
  };
  const zeigen = (k?: string): void => {
    const an = k ? kette(k) : null;
    svg.classList.toggle('aktiv', !!an);
    knoten.forEach((g, key) => g.classList.toggle('an', !!an?.has(key)));
    linien.forEach((l) => l.g.classList.toggle('an', !!an && an.has(l.von) && an.has(l.nach)));
  };
  svg.addEventListener('pointerover', (ev) => zeigen((ev.target as Element).closest<SVGElement>('[data-k]')?.dataset.k));
  // Auf dem iPad bleibt die Kette nach dem Antippen stehen.
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') zeigen(); });
  return svg;
}

/** Wofür welche Maschine da ist, je Arbeit. */
function machineTable(): HTMLElement {
  const crops = (action: ActionId): string => CROP_IDS.filter((c) => harvestAction(c) === action).map((c) => CROPS[c].name).join(', ');
  const waren: Record<ActionId, string> = {
    saeen: CROP_IDS.map((c) => CROPS[c].name).join(', '),
    ernten: crops('ernten'),
    roden: crops('roden'),
    haeckseln: crops('haeckseln'),
    maehen: 'Wiesen (Heu)',
    abholzen: 'Wald; bringt das Holz gleich zum Holzbetrieb',
    transport: 'Vom Hof die Ernten, von einem Betrieb dessen Produkte',
  };
  return table(['', 'Maschine', 'Arbeit', 'Wofür'], MACHINE_IDS.map((id) => {
    const m = MACHINES[id];
    return [machinePreview(id), m.name, m.actions.map((a) => ACTION_LABEL[a]).join(', '), m.actions.map((a) => waren[a]).join('; ')];
  }));
}

function chainSection(): HTMLElement {
  const kette = (titel: string, bild: SVGSVGElement, info: string): HTMLElement => el('div', { class: 'kette' }, el('h4', {}, titel), bild, p(info));
  return section('Warenketten und Preise',
    p('Je Betriebsart ein Bild: links, was ankommt und welche Maschinen dafür nötig sind, rechts, was daraus wird.'),
    ...BUYER_KINDS.map((k) => kette(
      BUYERS[k].plural,
      flussbild(BUYERS[k].name, formatEuro(BETRIEB_PRICE[k]), k === 'obsthof' ? [{ box: 'Obstbäume', label: 'wächst von selbst' }] : BUYERS[k].goods.map(zufluss), abfluesse(k)),
      betriebInfo(k))),
    kette('Solar und Windkraft',
      flussbild('Solar und Windkraft', `ab ${formatEuro(ENERGIE.pricePerKw.solar)}/kW`, [{ box: 'Sonne, Wind', label: '' }], [{ box: 'Stromnetz', label: perKwh(ENERGIE.feedInPricePerKwh) }]),
      `Kaufpreis je kW: Solar ${formatEuro(ENERGIE.pricePerKw.solar)}, Wind ${formatEuro(ENERGIE.pricePerKw.wind)}. Der Netzbetreiber zahlt ${ct(ENERGIE.feedInPricePerKwh)} je kWh Strom.`),
    machineTable(),
    table(['Ware', 'Abnehmer', 'Preis je t'], GOOD_IDS.map((g) => [GOODS[g].name, abnehmerArten(g), formatEuro(GOODS[g].pricePerT)])),
    list(
      'Lieferst du an einen Betrieb, der dir nicht gehört, wirst du gleich bezahlt: vom Mitspieler, dem er gehört, sonst von der Gemeinde. Lieferst du in deinen eigenen Betrieb, verdienst du erst, wenn das Produkt verkauft ist. Jeder Besitzer kann die Annahme von Mitspielern abschalten.',
      'Alle Preise sind fest.',
    ));
}

/** Inhalt der Anleitung; wird im Startbildschirm und im Spiel verwendet. */
export function helpContent(): HTMLElement {
  return el('div', { class: 'help' },
    section('Worum geht es?',
      p('Du bewirtschaftest einen Hof in der Gemeinde Maisach, allein oder zusammen mit bis zu neun Mitspielern an anderen Computern. Auf der Startseite wählst du „Einzelspieler“ oder „Mehrspieler“ und dann, in welchem Ort dein Hof liegt: Jedes Dorf und jeder Weiler hat einen Hof auf dem Platz eines echten Bauernhofs, mit zwei Äckern zum Start. Pachte Felder, säe und ernte mit deinen Maschinen und verdiene Geld. Mit dem Gewinn kaufst du Saatgut, weitere Maschinen, Felder, Betriebe und Kraftwerke.')),
    section('Auf einen Blick',
      p('So kommt Geld herein: Du pachtest Felder, erntest und lieferst. Fremde Betriebe bezahlen die Ware sofort. Dein eigener Betrieb macht daraus ein Produkt, das mehr einbringt; Geld gibt es dann erst, wenn es verkauft ist. Holz bringt der Harvester ohne Umweg über das Lager zum Holzbetrieb.'),
      kreislaufbild(),
      p('Der Weg jeder Ware, von links nach rechts. Zeig auf einen Kasten (auf dem iPad: antippen), dann siehst du seine ganze Kette. Grüner Rand: Hier zahlen Kunden.'),
      warenfluss()),
    chainSection(),
    section('Steuerung',
      list(
        'Karte verschieben: mit gedrückter linker Maustaste ziehen oder mit den Pfeiltasten bzw. W, A, S, D.',
        'Zoomen: Mausrad, die Tasten + und − oder die Knöpfe an der kleinen Karte, auf dem iPad mit zwei Fingern.',
        'Das Karten-Symbol unten links klappt die kleine Karte auf und zu. Sie zeigt die ganze Gemeinde: Ein Klick darauf springt dorthin, „Hof“ zentriert deinen Hof.',
        'Links oben liegen die Symbole für Verwaltung (Säulenhaus), Bauernhofverwaltung (Scheune), Energieverwaltung (Blitz), Statistik, Auswertung (nur im Mehrspieler) und Postfach. Ein Klick auf Säulenhaus, Scheune oder Blitz klappt das Menü auf, ein zweiter wieder zu.',
        'Im Mehrspieler läuft die Zeit für alle gleich schnell und lässt sich nicht anhalten. Wie schnell (4×, 6× oder 8×), stellt ihr im Warteraum ein. Ist kein Spieler verbunden, steht die Welt still. Im Einzelspieler stellst du das Tempo jederzeit oben in der Leiste um, auch auf Pause.',
        'Esc schließt Fenster, Menüs und die Auswahl.',
      )),
    section('Felder pachten',
      p(`Öffne das Rathaus (Knopf in der Verwaltung oder Klick auf das Rathaus-Symbol an der Schulstraße in Maisach). Dort siehst du alle freien Felder, nach Entfernung zu deinem Hof sortiert (das nächste zuerst). Mit „Zeigen“ springt die Karte hin, „Pachten“ bucht die erste Jahrespacht ab (Acker ${formatEuro(RENT_PER_HA_YEAR.acker)}, Wiese ${formatEuro(RENT_PER_HA_YEAR.wiese)}, Wald ${formatEuro(RENT_PER_HA_YEAR.wald)} je Hektar und Jahr).`),
      p('Die Farben zeigen, was ein Grundstück ist: Acker sind ocker bis braun, Wiesen hellgrün, Wald dunkelgrün mit Bäumen. Blau umrandet sind deine eigenen Felder, rot gefärbt die Felder deiner Mitspieler.'),
      p('Die Pacht läuft unbefristet. Die Jahrespacht wird jedes Jahr am Jahrestag der Pachtung abgebucht. Du kannst sie jederzeit kündigen: Im Auswahlfeld des Feldes oder im Rathaus unter „Meine Pachten“. Sie endet dann am nächsten Jahrestag der Pachtung, bis dahin kannst du das Feld weiter nutzen, und die Kündigung lässt sich zurücknehmen. Danach fällt das Feld an die Gemeinde zurück und was noch wächst, geht verloren. Auch wenn dein Konto für die Jahrespacht zu weit überzogen ist, wird die Pacht beendet.')),
    section('Säen und ernten',
      list(
        'Im Saatgut-Laden kaufst du Saatgut je Hektar. Anbauen kannst du nur, was du auch ernten kannst; auch Saatgut gibt es nur dafür. Weizen, Gerste und Raps gehen von Anfang an, für Kartoffeln brauchst du erst einen Kartoffelroder, für Mais einen Maishäcksler. Jede Frucht hat ihre eigene Aussaatzeit. Der Vorrat steht auf dem Knopf „Saatgut“ in der Bauernhofverwaltung. Der Knopf und das Scheunen-Symbol blinken rot, wenn ein Feld jetzt bestellt werden soll und das Saatgut dafür nicht reicht.',
        'Säen geht nur auf brachen Äckern und nur in der Aussaatzeit. Danach wächst die Frucht, bis sie erntereif ist. Du bekommst Post. Wie lange eine Frucht bis zur Reife braucht, siehst du als Mouse-Over in der Fruchtauswahl; im Feldpanel läuft die Restzeit mit.',
        'Ernte nicht zu spät: Überreife Frucht bringt weniger Ertrag.',
        'Die Sämaschine sät jede Frucht. Kartoffeln erntet nur der Kartoffelroder, Mais nur der Maishäcksler; Weizen, Gerste und Raps erntet der Mähdrescher.',
        `Wiesen kannst du von Mai bis September mähen. Das Heu trocknet ${GRAS.dryDays} Tage auf der Wiese und kommt dann ins Lager am Hof. Wald lässt sich abholzen, der Harvester bringt das Holz direkt zu einem Holzbetrieb. Der Wald wächst in etwa drei Jahren nach, auch wenn ihn inzwischen jemand anderes pachtet.`,
      )),
    section('Maschinen',
      list(
        'Im Maschinenhandel kaufst du Traktoren mit Sämaschine, Mähdrescher, Kartoffelroder, Maishäcksler, Traktoren mit Mähwerk, Forst-Harvester und Lieferwagen. Jedes Fahrzeug gibt es in einer Größe; schneller geht es mit mehreren. Bei jeder Maschine steht, wie viele du schon besitzt. Auf dem Hof stehen schon ein Traktor mit Sämaschine, ein Mähdrescher und ein Lieferwagen.',
        'Es gibt keine Handarbeit: Gesät, geerntet, gerodet, gemäht und abgeholzt wird nur von Maschinen, die du einem Feld dauerhaft zuordnest (Abschnitt „Automatik“). Mais, Heu, Gerste, Weizen, Raps und Kartoffeln fährt der Lieferwagen des Hofs von selbst zu den Abnehmern, so wie es deine Verteilung vorsieht.',
        'Jeder Lieferwagen gehört fest zum Hof oder zu einem deiner Betriebe und parkt dort. Der Wagen des Hofs fährt nur die Ernten aus dem Lager, der Wagen eines Betriebs nur dessen Produkte. Im Auswahlfeld des Wagens stellst du unter „Gehört zu“ jederzeit um; einen laufenden Auftrag fährt er noch zu Ende.',
        'Eine Feldmaschine fährt über die Straßen zum Feld, arbeitet Spur für Spur und kehrt danach zum Hof zurück. Mit „Abbrechen“ im Auswahlfeld rechts holst du sie zurück.',
        'Fahren und Arbeiten kosten nichts, nur das Tanken. Verkaufen kannst du Maschinen nicht.',
      )),
    section('Automatik: Maschinen dauerhaft zuordnen',
      p('Säen und Ernten übernehmen die zugeordneten Maschinen. Wähle ein gepachtetes Feld an. Im Auswahlfeld rechts gibt es den Bereich „Automatik“.'),
      list(
        'Dort ordnest du dem Feld eine Maschine zu, die säen soll, und eine, die erntet (bei Kartoffeln den Kartoffelroder unter „Roden“, bei Mais den Maishäcksler unter „Häckseln“). In der Liste steht bei jeder Maschine gleich die Auslastung (Balken und Prozent), so siehst du, welche noch Luft hat. Eine Maschine kann mehrere Felder betreuen, sie fährt dann zum nächsten Feld, auf dem etwas zu tun ist.',
        'Die Maschine fährt von selbst los, sobald geerntet, gemäht oder abgeholzt werden kann. Gesät wird, sobald ein Acker brach ist und die Aussaatzeit begonnen hat.',
        'Bei Äckern wählst du im Auswahlfeld unter „Anbau“, welche Frucht dort jedes Jahr wächst. Wählbar ist nur, wofür du die Maschinen hast: eine Sämaschine und zum Ernten einen Mähdrescher, für Kartoffeln einen Kartoffelroder, für Mais einen Maishäcksler. Gesät wird, sobald das Feld in ihrer Aussaatzeit brach ist. Auf jedem Acker wächst eine Frucht im Jahr; verschiedene Äcker können gleichzeitig verschiedene Früchte tragen.',
        'Das Saatgut musst du selbst kaufen. Fehlt es, bekommst du Post und die Aussaat wartet.',
        'Die Feldübersicht listet alle gepachteten Felder mit Zustand und zeigt, welche per Automatik bewirtschaftet werden und von welcher Maschine.',
        'Im Fuhrpark siehst du alle Maschinen mit ihrer Auslastung (Anteil der letzten 30 Tage, in denen sie im Einsatz war: Arbeit, Fahrt oder Tanken, statt am Hof zu stehen) und die Felder, die ihnen zugeordnet sind. Von dort kannst du ein Feld anzeigen oder die Zuordnung lösen. „Details“ (oder ein Klick auf das Bild) springt zur Maschine auf der Karte und öffnet ihr Auswahlfeld.',
        'Zugeordnete Felder tragen auf der Karte ein Symbol der Maschine. Es geht auch über die Maschine: Maschine anklicken, Feld anklicken und im Menü „Dauerhaft zuordnen“ wählen.',
        'Die Zuordnung hebst du im Auswahlfeld wieder auf („keine Maschine“).',
      )),
    section('Lager, Abnehmer und Lieferung',
      list(
        'Mais, Heu, Gerste, Weizen, Raps und Kartoffeln bringen beim Ernten und Mähen kein Geld. Sie kommen ins Lager am Hof (Knopf „Lager“ in der Bauernhofverwaltung), das Heu erst nach dem Trocknen. Holz bringt der Harvester gleich zum Holzbetrieb und wird dort bezahlt.',
        `Bezahlt wird erst beim Abnehmer: Mais (${formatEuro(GOODS.mais.pricePerT)} je Tonne) an einer Biogasanlage, Heu (${formatEuro(GOODS.heu.pricePerT)}) bei einem Pferdehof, Gerste in der Brauerei (${formatEuro(GOODS.gerste.pricePerT)}), Weizen in einer Bäckerei (${formatEuro(GOODS.weizen.pricePerT)}), Raps bei einem Viehzuchtbetrieb (${formatEuro(GOODS.raps.pricePerT)}), Kartoffeln bei einem Gemüsehof oder Supermarkt (${formatEuro(GOODS.kartoffel.pricePerT)}) und Holz bei einem Holzbetrieb (${formatEuro(GOODS.holz.pricePerT)}).`,
        'Alle Betriebe sind auf der Karte markiert, im Lager-Fenster stehen Name und Adresse der Abnehmer.',
        `Die ${RAW_GOOD_IDS.length} Waren aus dem Lager fährt der Lieferwagen des Hofs. Einer steht gratis dort, weitere gibt es im Maschinenhandel; sie gehören zuerst zum Hof. Ein Lieferwagen fasst ${MACHINES.lieferwagen.loadT} t und lädt immer nur eine Sorte, zuerst die mit dem größten Vorrat.`,
        'Wohin er liefert, bestimmt deine Verteilung. Er fährt von selbst los, sobald genug im Lager liegt. Ist dem Hof kein Lieferwagen zugeordnet, bleiben die Ernten liegen.',
      )),
    section('Verteilung',
      list(
        'Unter „Verteilung“ (in der Verwaltung) legst du für jede Ware fest, welcher Anteil wohin geht: eine Zeile je gekauftem Betrieb, deinem oder dem eines Mitspielers, und eine Zeile „Gemeinde“ für alle unverkauften, die reihum drankommen. Zusammen müssen es 100 % sein; bei 0 % wird die Ware nicht geliefert.',
        'Die Verteilung gilt für alle deine Fahrzeuge und wirkt ab der nächsten Abfahrt. Das Spiel ändert sie nie von selbst. Anfangs geht alles an die Gemeinde.',
        'Kaufst du oder ein Mitspieler einen Betrieb, öffnet sich die Verteilung zum Anpassen. Hast du selbst gekauft, sind dort nur noch deine eigenen Betriebe vorbelegt; das gilt, sobald du „Speichern“ drückst. Betriebe von Mitspielern stehen auf 0 %. Kaufst du die Brauerei, gibt es für Gerste keine Gemeinde mehr: Sie steht dann bei dir auf 100 %. Kauft sie ein Mitspieler, stell deine Gerste auf seine Brauerei, sonst bleibt sie liegen.',
        'Nimmt ein Ziel gerade nichts an (Lager voll, Annahme abgeschaltet, Besitzer kann nicht zahlen), geht die Ladung an die anderen Ziele. Nimmt keines an, bleibt die Ware liegen. Dann meldet sich ein Fenster „Ware bleibt liegen“ mit dem Grund. Sind deine eigenen Betriebe voll, geht der Rest an die Gemeinde. Erst wenn es dort keinen Abnehmer mehr gibt, wartet die Ware, bis deine Kunden wieder Platz geschaffen haben. Fruchtsaft bleibt nie liegen: Den kaufen dann Kunden ab Hof.',
      )),
    section('Eigene Betriebe',
      list(
        'Biogasanlagen, Pferdehöfe, Bäckereien, die Brauerei, Viehzuchtbetriebe, Metzger, Gaststätten, Holzbetriebe, Gemüsehöfe, Obsthöfe, den Getränkemarkt und Supermärkte kannst du kaufen: im Rathaus unter „Betriebe“ (dort lässt sich die Liste nach Art filtern) oder mit einem Klick auf den Betrieb in der Karte. Jeder Betrieb gehört nur einem Spieler. Kaufen kannst du nur, was du selbst beliefern kannst, mit mindestens einer seiner Waren: eine Biogasanlage mit Maishäcksler, einen Pferdehof mit Traktor mit Mähwerk, einen Holzbetrieb mit Forst-Harvester, einen Metzger mit eigener Viehzucht, den Getränkemarkt mit eigenem Obsthof, eine Gaststätte mit eigener Bäckerei, der Brauerei oder einem Obsthof, einen Supermarkt mit einer seiner fünf Waren. Beim Gemüsehof ist der Kartoffelroder dabei.',
        `Biogasanlage: ${betriebInfo('biogas')} Das Gas wird sofort bezahlt.`,
        `Bäckerei: ${betriebInfo('baeckerei')} Die Ware selbst bringt dabei kein Geld, erst das verkaufte Brot.`,
        `Brauerei: ${betriebInfo('brauerei')} Geld gibt es auch hier erst für das verkaufte Bier.`,
        `Viehzucht: ${betriebInfo('viehzucht')} Die Milch geht an Supermärkte, das Fleisch an Metzger.`,
        `Holzbetrieb: ${betriebInfo('holzbetrieb')}`,
        `In deiner eigenen Metzgerei verkaufst du Fleisch an Endkunden. ${betriebInfo('metzger')}`,
        `Auf deinem Pferdehof kannst du mit Heu Reitstunden anbieten: Jeden Tag werden bis zu ${PFERDEHOF.perDayT.toLocaleString('de-DE')} t aus dem Vorrat verfüttert, und die Reitstunden bringen ${formatEuro(PFERDEHOF.pricePerT)} je verfütterter Tonne. Ins Lager passen ${PFERDEHOF.capT} t; von Oktober bis April wird nicht gemäht, dafür brauchst du Vorrat.`,
        `Im Hofladen deines Gemüsehofs kaufen die Kunden jeden Tag bis zu ${GEMUESEHOF.perDayT.toLocaleString('de-DE')} t Kartoffeln aus dem Vorrat, für ${formatEuro(GEMUESEHOF.pricePerT)} je Tonne. Ins Lager passen ${GEMUESEHOF.capT} t. Beim Kauf ist ein Kartoffelroder dabei.`,
        `Auf deinem Obsthof wachsen Äpfel, Kirschen oder Blaubeeren, aus denen gleich Fruchtsaft wird. ${betriebInfo('obsthof')} Ernten musst du nichts. Getränkemarkt, Gaststätten und Supermärkte zahlen mehr als die Kunden ab Hof (${formatEuro(GOODS.saft.pricePerT)} je Tonne); wie viel wohin geht, stellst du in der Verteilung ein.`,
        `In deinem Getränkemarkt kaufen Kunden Fruchtsaft, den dein Obsthof oder ein Mitspieler dorthin liefert. ${betriebInfo('getraenkemarkt')}`,
        `Der Supermarkt ist der teuerste Betrieb (${formatEuro(SUPERMARKT.price)}) und verkauft fünf Waren. ${betriebInfo('supermarkt')} Je mehr verschiedene Waren du lieferst, desto mehr verdienst du.`,
        'Brot, Bier, Fruchtsaft, Milch und Fleisch holt der Lieferwagen des Betriebs von selbst ab und bringt sie nach deiner Verteilung zu den Abnehmern. Beim Kauf einer Bäckerei, der Brauerei, eines Obsthofs oder einer Viehzucht ist ein eigener Lieferwagen dabei. Ist einem Betrieb keiner zugeordnet, bleibt seine Ware dort liegen.',
        `In deiner eigenen Gaststätte kaufen die Gäste jeden Tag aus dem Vorrat und bringen mehr als eine Gaststätte, die dir nicht gehört. Je Ware passen ${GASTSTAETTE.capT} t ins Lager, ein volles Lager nimmt nichts mehr an.`,
        'Im Auswahlfeld deines Betriebs schaltest du „Lieferungen von Mitspielern annehmen“ ein oder aus. Lieferungen von Mitspielern bezahlst du zum festen Preis von deinem Konto und verarbeitest die Ware selbst. Reicht dein Guthaben nicht, nimmt der Betrieb sie nicht an.',
      )),
    section('Energie und Strom',
      list(
        'In der Energieverwaltung (Blitz-Symbol links oben) gibt es „Strom“ (Erzeugung und Erlös) und „Kraftwerke“ (kaufen und ansehen).',
        'Zum Start gehört dir kein Kraftwerk. Solarfelder und das Windkraftwerk stehen an echten Standorten in der Gemeinde und lassen sich kaufen (hier, im Rathaus unter „Betriebe“ oder mit einem Klick auf der Karte). Solar liefert im Sommer viel, Wind eher im Winter. Die Anlagen sind für das Spiel verkleinert.',
        `Der erzeugte Strom wird jeden Tag an den Netzbetreiber verkauft: ${ct(ENERGIE.feedInPricePerKwh)} je kWh. Deine Betriebe brauchen keinen Strom.`,
      )),
    section('Tanken',
      p(`Jede Maschine hat einen Tank, der beim Fahren und noch stärker bei der Feldarbeit leer wird. Den Füllstand siehst du im Auswahlfeld und im Fuhrpark. Ist der Tank leer, fährt die Maschine von selbst zur Tankstelle, tankt voll und setzt ihre Arbeit an der Stelle fort, wo sie aufgehört hat. In der Verteilung stellst du unter „Tanken“ ein, wo: an der nächsten oder immer an einer bestimmten. Der Liter kostet ${formatEuroL(FUEL_PRICE_PER_L)}. Die Tankstellen sind auf der Karte eingezeichnet und im Fuhrpark aufgelistet.`),
      p(`Tankstellen kannst du kaufen (${formatEuro(TANKSTELLE.price)}, im Rathaus unter „Betriebe“ oder mit einem Klick auf die Tankstelle). An deiner eigenen tankst du für ${formatEuroL(TANKSTELLE.einkaufPerL)} je Liter. An jedem Liter, den alle anderen dort tanken, verdienst du ${formatEuroL(FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL)}.`)),
    section('Geld',
      p(`Du startest mit etwas Kapital. Das Konto darf bis ${formatEuro(-DISPO_LIMIT)} ins Minus (Dispo). Saatgut lässt sich dann noch kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Ist das Konto zu weit überzogen, wird die Pacht gekündigt.`),
      p('Im Fenster „Statistik“ siehst du, woher das Geld kommt und wohin es geht: Einnahmen je Ware, von Gästen, aus Reitstunden, Hofladen, Fruchtsaft ab Hof, Getränkemarkt, Supermärkten, Metzgereien, Biogas, Brennholz und Möbeln, Strom und Tankstellen, Ausgaben für Pacht, Saatgut, Kraftstoff, Maschinen, Betriebe und Kraftwerke, je Spieljahr oder insgesamt.')),
    section('Einzelspieler',
      list(
        'Du spielst allein in der ganzen Gemeinde, ohne Ziel und ohne Ende. Auch dafür brauchst du einen Einladungslink.',
        'Das Spiel läuft ganz in deinem Browser. Die Zeit läuft weiter, solange der Tab offen ist, auch im Hintergrund. Schließt du ihn, steht sie.',
        'Es gibt einen Spielstand je Browser. „Neues Spiel“ auf der Startseite ersetzt ihn. Auf einem anderen Gerät oder in einem anderen Browser ist er nicht da.',
        'Öffnest du das Spiel in einem zweiten Fenster, geht es dort weiter und das erste hält an.',
      )),
    section('Mehrspieler und Auswertung',
      list(
        `Mitspielen geht nur mit einem Einladungslink. Öffne ihn einmal, dann merkt ihn sich dein Browser, und du kommst auch über die Hauptseite ins Spiel. Öffnest du ihn auf einem anderen Gerät, spielst du dort im selben Hof weiter. Nach der Anmeldung landest du im Warteraum. Dort stehen alle, die mitspielen wollen. Die Runde beginnt, sobald alle auf „Start“ gedrückt haben. Wer andere länger als ${MP.startFristMinutes} Minuten darauf warten lässt, verliert seinen Platz. Während eine Runde läuft, kann niemand neu dazukommen.`,
        'Jeder Spieler hat einen eigenen Hof, eigene Felder und eigene Maschinen. Jedes Feld, jeder Betrieb, jedes Kraftwerk und jede Tankstelle gehört immer nur einem Spieler; was ein Mitspieler besitzt, kannst du nicht pachten oder kaufen.',
        'Die Maschinen deiner Mitspieler siehst du blass auf der Karte, ihre Felder sind rot. Alles wird laufend abgeglichen.',
        `Das Sprechblasen-Symbol unten rechts öffnet den Chat mit allen Mitspielern, im Warteraum und im Spiel. Bei neuen Nachrichten blinkt es. Auf der Startseite steht der Chat immer offen; dort kann auch schreiben, wer noch nicht mitspielt (ohne Namen, als „(Gast)“). Eine Nachricht hat höchstens ${CHAT.maxLength} Zeichen; die letzten ${CHAT.keep} bleiben bis zum Ende der Runde erhalten.`,
        'Im Fenster „Auswertung“ vergleichst du alle Spieler nach Vermögen (Geld plus Wert von Maschinen, Kraftwerken, Betrieben, Tankstellen, Lager und Saatgut).',
        'Wer die Verbindung verliert, kann mit demselben Browser zurückkehren. Wer 30 Minuten getrennt ist, scheidet aus: Hof, Felder, Betriebe, Kraftwerke und Tankstellen werden wieder frei. Über „Spiel verlassen“ in den Einstellungen gibst du alles sofort frei.',
        'Jeder Spieler kann in den Einstellungen mit „Spiel für alle beenden“ die Runde beenden (mit zweifacher Rückfrage). Alle sehen, wer beendet hat, und die Schlusswertung. Danach beginnt eine neue Runde im Warteraum.',
      )),
    section('Speichern',
      p('Im Mehrspieler speichert der Server die Spielwelt laufend. Dein Browser merkt sich deinen Namen, so kommst du beim nächsten Start gleich in deinen Hof zurück. Den Einzelspieler speichert nur dein Browser, alle 30 Sekunden und beim Verlassen. Löschst du die Websitedaten, ist der Spielstand weg.')),
  );
}
