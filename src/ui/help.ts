import {
  BETRIEB_PRICE, BIOGAS, BUYERS, BUYER_KINDS, CHAT, CROPS, CROP_IDS, DISPO_LIMIT, ENERGIE, FUEL_PRICE_PER_L, TANKSTELLE,
  GASTSTAETTE, GEMUESEHOF, GETRAENKEMARKT, GOODS, GOOD_IDS, GRAS, HOLZBETRIEB, MACHINES, MACHINE_IDS, MP, OBSTHOF, PFERDEHOF, RENT_PER_HA_YEAR, SUPERMARKT,
  type ActionId, type MachineTypeId,
} from '../config/balance';
import { harvestAction } from '../core/fields';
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

/** Schaubild der Warenketten mit Preisen und den Maschinen für jeden Schritt; alle Werte aus der Konfiguration. */
function chainDiagram(): SVGSVGElement {
  const svg = svgNode('svg', { viewBox: '0 0 1240 900', class: 'chains', role: 'img', 'aria-label': 'Schaubild der Warenketten mit Preisen und Maschinen' });
  const marker = svgNode('marker', { id: 'chain-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' });
  marker.appendChild(svgNode('path', { d: 'M0 0L10 5L0 10Z', fill: '#4a3b28' }));
  const defs = svgNode('defs', {});
  defs.appendChild(marker);
  const SPRITE_W = 56;
  for (const id of MACHINE_IDS) {
    const { url, w, h } = spriteImage(MACHINES[id].sprite);
    const height = (SPRITE_W * h) / w;
    defs.appendChild(svgNode('image', { id: `chain-${id}`, href: url, y: -height / 2, width: SPRITE_W, height }));
  }
  svg.appendChild(defs);

  const text = (x: number, y: number, label: string, size: number, fill = '#4a3b28', anchor = 'middle') => {
    const t = svgNode('text', { x, y, 'font-size': size, fill, 'text-anchor': anchor });
    t.textContent = label;
    svg.appendChild(t);
  };
  const box = (x: number, y: number, w: number, h: number, title: string, sub?: string) => {
    svg.appendChild(svgNode('rect', { x, y, width: w, height: h, rx: 8, fill: '#fbf6ea', stroke: '#8a7550', 'stroke-width': 2 }));
    text(x + w / 2, y + h / 2 + (sub ? -5 : 7), title, 20);
    if (sub) text(x + w / 2, y + h / 2 + 20, sub, 14, '#8a7d68');
  };
  const arrow = (x1: number, y1: number, x2: number, y2: number, label: string, lx: number, ly: number, anchor = 'start') => {
    svg.appendChild(svgNode('line', { x1, y1, x2, y2, stroke: '#4a3b28', 'stroke-width': 2, 'marker-end': 'url(#chain-arrow)' }));
    text(lx, ly, label, 16, '#4a3b28', anchor);
  };
  const priced = (g: keyof typeof GOODS): string => `${GOODS[g].name} ${formatEuro(GOODS[g].pricePerT)}/t`;
  /** Pfeil nach unten, rechts daneben der Preis und je Arbeitsschritt eine Zeile mit der Maschine. */
  const steps = (x: number, y1: number, y2: number, good: keyof typeof GOODS, ...machines: [MachineTypeId, string][]) => {
    arrow(x, y1, x, y2, priced(good), x + 8, y1 + 24);
    machines.forEach(([id, verb], i) => {
      const y = y1 + 50 + i * 38;
      svg.appendChild(svgNode('use', { href: `#chain-${id}`, x: x + 8, y }));
      text(x + 8 + SPRITE_W + 6, y + 5, verb, 16, '#8a7d68', 'start');
    });
  };

  box(250, 20, 770, 60, 'Acker');
  box(10, 20, 180, 60, 'Wiese');
  box(10, 230, 180, 60, 'Pferdehof', formatEuro(BETRIEB_PRICE.pferdehof));
  box(10, 380, 180, 60, 'Reitschüler');
  box(250, 230, 170, 60, 'Biogasanlage', formatEuro(BETRIEB_PRICE.biogas));
  box(470, 230, 150, 60, 'Bäckerei', formatEuro(BETRIEB_PRICE.baeckerei));
  box(680, 230, 150, 60, 'Brauerei', formatEuro(BETRIEB_PRICE.brauerei));
  box(870, 230, 150, 60, 'Gemüsehof', formatEuro(BETRIEB_PRICE.gemuesehof));
  box(470, 380, 360, 60, 'Gaststätte', formatEuro(BETRIEB_PRICE.gaststaette));
  box(870, 380, 150, 60, 'Kunden');
  box(250, 380, 170, 60, 'Gasnetz');
  box(470, 490, 360, 50, 'Gäste');
  box(1060, 20, 160, 60, 'Wald');
  box(1060, 230, 160, 60, 'Holzbetrieb', formatEuro(BETRIEB_PRICE.holzbetrieb));
  box(1060, 380, 160, 60, 'Kunden');
  box(10, 570, 180, 60, 'Solar / Wind', `ab ${formatEuro(ENERGIE.pricePerKw.solar)}/kW`);
  box(330, 570, 130, 60, 'Stromnetz');
  box(520, 570, 480, 60, 'Obsthof', formatEuro(BETRIEB_PRICE.obsthof));
  box(1060, 570, 160, 60, 'Kunden', `ab Hof ${formatEuro(OBSTHOF.pricePerT)}/t`);
  box(170, 730, 180, 60, 'Gaststätte', formatEuro(BETRIEB_PRICE.gaststaette));
  box(520, 730, 200, 60, 'Getränkemarkt', formatEuro(BETRIEB_PRICE.getraenkemarkt));
  box(820, 730, 180, 60, 'Supermarkt', formatEuro(BETRIEB_PRICE.supermarkt));
  box(1060, 730, 160, 60, 'Kartoffeln', 'Brot, Bier');
  box(170, 840, 180, 50, 'Gäste');
  box(520, 840, 200, 50, 'Kunden');
  box(820, 840, 180, 50, 'Kunden');

  steps(30, 80, 228, 'heu', ['traktor_maehwerk', 'mähen'], ['lieferwagen', 'liefern']);
  steps(280, 80, 228, 'mais', ['traktor_saat', 'säen'], ['maehdrescher', 'ernten'], ['lieferwagen', 'liefern']);
  steps(500, 80, 228, 'weizen', ['traktor_saat', 'säen'], ['maehdrescher', 'ernten'], ['lieferwagen', 'liefern']);
  steps(710, 80, 228, 'gerste', ['traktor_saat', 'säen'], ['maehdrescher', 'ernten'], ['lieferwagen', 'liefern']);
  steps(895, 80, 228, 'kartoffel', ['traktor_saat', 'säen'], ['roder', 'roden'], ['lieferwagen', 'liefern']);
  steps(1080, 80, 228, 'holz', ['harvester', 'abholzen'], ['harvester', 'liefern']);
  steps(500, 290, 378, 'brot', ['lieferwagen', 'liefern']);
  steps(710, 290, 378, 'bier', ['lieferwagen', 'liefern']);
  arrow(30, 290, 30, 378, `Reiten ${formatEuro(PFERDEHOF.pricePerT)}/t Heu`, 38, 340);
  arrow(650, 440, 650, 488, `Bier ${formatEuro(GASTSTAETTE.guestPricePerT.bier!)}/t · Brot ${formatEuro(GASTSTAETTE.guestPricePerT.brot!)}/t`, 656, 469);
  const perKwh = (euro: number): string => `${euro.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €/kWh`;
  arrow(190, 600, 328, 600, perKwh(ENERGIE.feedInPricePerKwh), 259, 590, 'middle');
  arrow(1000, 600, 1058, 600, '', 0, 0);
  steps(540, 630, 728, 'obst', ['lieferwagen', 'liefern']);
  steps(840, 630, 728, 'obst', ['lieferwagen', 'liefern']);
  arrow(520, 760, 352, 760, priced('saft'), 435, 750, 'middle');
  arrow(720, 760, 818, 760, GOODS.saft.name, 768, 750, 'middle');
  arrow(1060, 760, 1002, 760, '', 0, 0);
  arrow(190, 790, 190, 838, `${GOODS.saft.name} ${formatEuro(GASTSTAETTE.guestPricePerT.saft!)}/t`, 198, 819);
  arrow(540, 790, 540, 838, `${GOODS.saft.name} ${formatEuro(GETRAENKEMARKT.pricePerT)}/t`, 548, 819);
  arrow(840, 790, 840, 838, `z. B. ${GOODS.obst.name} ${formatEuro(SUPERMARKT.guestPricePerT.obst!)}/t`, 848, 819);
  arrow(895, 290, 895, 378, `Hofladen ${formatEuro(GEMUESEHOF.pricePerT)}/t`, 903, 340);
  arrow(280, 290, 280, 378, perKwh(BIOGAS.gasPricePerKwh), 288, 340);
  const { brennholz, moebel } = HOLZBETRIEB.produkte;
  arrow(1080, 290, 1080, 378, `${brennholz.name} ${formatEuro(brennholz.pricePerT)}/t`, 1088, 328);
  text(1088, 350, `${moebel.name} ${formatEuro(moebel.pricePerT)}/t`, 16, '#4a3b28', 'start');
  return svg;
}

/** Wofür welche Maschine da ist, je Arbeit. */
function machineTable(): HTMLElement {
  const crops = (action: ActionId): string => CROP_IDS.filter((c) => harvestAction(c) === action).map((c) => CROPS[c].name).join(', ');
  const waren: Record<ActionId, string> = {
    saeen: CROP_IDS.map((c) => CROPS[c].name).join(', '),
    ernten: crops('ernten'),
    roden: crops('roden'),
    maehen: 'Wiesen (Heu)',
    abholzen: 'Wald; bringt das Holz gleich zum Holzbetrieb',
    // Holz fährt der Harvester selbst
    transport: MACHINES.lieferwagen.hauls!.filter((g) => g !== 'holz').map((g) => GOODS[g].name).join(', '),
  };
  return table(['', 'Maschine', 'Arbeit', 'Wofür'], MACHINE_IDS.map((id) => {
    const m = MACHINES[id];
    return [machinePreview(id), m.name, m.actions.map((a) => ACTION_LABEL[a]).join(', '), m.actions.map((a) => waren[a]).join('; ')];
  }));
}

function chainSection(): HTMLElement {
  const goods = GOOD_IDS.map((g) => [GOODS[g].name, abnehmerArten(g), formatEuro(GOODS[g].pricePerT)]);
  return section('Warenketten und Preise',
    chainDiagram(),
    p('Neben den Pfeilen steht, welche Maschine für welchen Schritt gebraucht wird:'),
    machineTable(),
    list(
      'Mais → Biogasanlage → Biogas ins Gasnetz.',
      'Wiese → Heu → Pferdehof → Reitstunden.',
      'Weizen → Bäckerei → Brot → Gaststätte oder Supermarkt → Gäste und Kunden.',
      'Gerste → Brauerei → Bier → Gaststätte oder Supermarkt → Gäste und Kunden.',
      'Kartoffeln → Gemüsehof (Hofladen) oder Supermarkt → Kunden.',
      'Obsthof → Obst → Supermarkt → Kunden. Was liegen bleibt, kaufen Kunden ab Hof.',
      'Obsthof → Obst → Getränkemarkt → Fruchtsaft → Kunden im Markt, Gaststätten und Supermärkte.',
      'Holz → Holzbetrieb → Brennholz oder Möbel → Kunden. Der Harvester liefert direkt.',
      'Solarfelder und Windkraft → Strom an den Netzbetreiber.',
      'Lieferst du an einen Betrieb, der dir nicht gehört, wirst du gleich bezahlt: vom Mitspieler, dem er gehört, sonst von der Gemeinde. Lieferst du in deinen eigenen Betrieb, verdienst du erst, wenn das Produkt verkauft ist. Jeder Besitzer kann die Annahme von Mitspielern abschalten.',
      'Alle Preise sind fest.',
    ),
    table(['Ware', 'Abnehmer', 'Preis je t'], [
      ...goods,
      ['Raps', 'beim Ernten verkauft', formatEuro(CROPS.raps.pricePerT!)],
    ]),
    table(['Betrieb', 'Kaufpreis', 'Verarbeitung'], [
      ...BUYER_KINDS.map((k) => [BUYERS[k].name, formatEuro(BETRIEB_PRICE[k]), betriebInfo(k)]),
      ['Kraftwerke', `je kW: Solar ${formatEuro(ENERGIE.pricePerKw.solar)}, Wind ${formatEuro(ENERGIE.pricePerKw.wind)}`, 'erzeugen Strom'],
    ]),
    p(`Der Netzbetreiber zahlt ${ct(ENERGIE.feedInPricePerKwh)} je kWh Strom und ${ct(BIOGAS.gasPricePerKwh)} je kWh Biogas.`));
}

/** Inhalt der Anleitung; wird im Startbildschirm und im Spiel verwendet. */
export function helpContent(): HTMLElement {
  return el('div', { class: 'help' },
    section('Worum geht es?',
      p('Du bewirtschaftest einen Hof in der Gemeinde Maisach, zusammen mit bis zu neun Mitspielern an anderen Computern. Beim Start gibst du deinen Namen ein und wählst, in welchem Ort dein Hof liegt: Jedes Dorf und jeder Weiler hat einen Hof auf dem Platz eines echten Bauernhofs, mit zwei Äckern zum Start. Pachte Felder, säe und ernte mit deinen Maschinen und verdiene Geld. Mit dem Gewinn kaufst du Saatgut, weitere Maschinen, Felder, Betriebe und Kraftwerke.')),
    chainSection(),
    section('Steuerung',
      list(
        'Karte verschieben: mit gedrückter linker Maustaste ziehen oder mit den Pfeiltasten bzw. W, A, S, D.',
        'Zoomen: Mausrad, die Tasten + und − oder die Knöpfe an der kleinen Karte, auf dem iPad mit zwei Fingern.',
        'Das Karten-Symbol unten links klappt die kleine Karte auf und zu. Sie zeigt die ganze Gemeinde: Ein Klick darauf springt dorthin, „Hof“ zentriert deinen Hof.',
        'Links oben liegen die Symbole für Verwaltung (Säulenhaus), Bauernhofverwaltung (Scheune), Energieverwaltung (Blitz), Statistik, Auswertung und Postfach. Ein Klick auf Säulenhaus, Scheune oder Blitz klappt das Menü auf, ein zweiter wieder zu.',
        'Die Zeit läuft für alle gleich schnell und lässt sich nicht anhalten. Wie schnell (4×, 6× oder 8×), stellt ihr im Warteraum ein. Ist kein Spieler verbunden, steht die Welt still.',
        'Esc schließt Fenster, Menüs und die Auswahl.',
      )),
    section('Felder pachten',
      p(`Öffne das Rathaus (Knopf in der Verwaltung oder Klick auf das Rathaus-Symbol an der Schulstraße in Maisach). Dort siehst du alle freien Felder, nach Entfernung zu deinem Hof sortiert (das nächste zuerst). Mit „Zeigen“ springt die Karte hin, „Pachten“ bucht die erste Jahrespacht ab (Acker ${formatEuro(RENT_PER_HA_YEAR.acker)}, Wiese ${formatEuro(RENT_PER_HA_YEAR.wiese)}, Wald ${formatEuro(RENT_PER_HA_YEAR.wald)} je Hektar und Jahr).`),
      p('Die Farben zeigen, was ein Grundstück ist: Acker sind ocker bis braun, Wiesen hellgrün, Wald dunkelgrün mit Bäumen. Blau umrandet sind deine eigenen Felder, rot gefärbt die Felder deiner Mitspieler.'),
      p('Die Pacht läuft unbefristet. Die Jahrespacht wird jedes Jahr am Jahrestag der Pachtung abgebucht. Du kannst sie jederzeit kündigen: Im Auswahlfeld des Feldes oder im Rathaus unter „Meine Pachten“. Sie endet dann am nächsten Jahrestag der Pachtung, bis dahin kannst du das Feld weiter nutzen, und die Kündigung lässt sich zurücknehmen. Danach fällt das Feld an die Gemeinde zurück und was noch wächst, geht verloren. Auch wenn dein Konto für die Jahrespacht zu weit überzogen ist, wird die Pacht beendet.')),
    section('Säen und ernten',
      list(
        'Im Saatgut-Laden kaufst du Saatgut je Hektar. Saatgut gibt es nur für Früchte, für die du die Erntemaschine hast: Für Kartoffeln brauchst du erst einen Kartoffelroder. Jede Frucht hat ihre eigene Aussaatzeit. Der Vorrat steht auf dem Knopf „Saatgut“ in der Bauernhofverwaltung. Der Knopf und das Scheunen-Symbol blinken rot, wenn ein Feld jetzt bestellt werden soll und das Saatgut dafür nicht reicht.',
        'Säen geht nur auf brachen Äckern und nur in der Aussaatzeit. Danach wächst die Frucht, bis sie erntereif ist. Du bekommst Post. Wie lange eine Frucht bis zur Reife braucht, siehst du als Mouse-Over in der Fruchtauswahl; im Feldpanel läuft die Restzeit mit.',
        'Ernte nicht zu spät: Überreife Frucht bringt weniger Ertrag.',
        'Kartoffeln legt die Sämaschine, ernten kann sie nur der Kartoffelroder. Alle anderen Früchte erntet der Mähdrescher.',
        `Wiesen kannst du von Mai bis September mähen. Das Heu trocknet ${GRAS.dryDays} Tage auf der Wiese und kommt dann ins Lager am Hof. Wald lässt sich abholzen, der Harvester bringt das Holz direkt zu einem Holzbetrieb. Der Wald wächst in etwa drei Jahren nach.`,
      )),
    section('Maschinen',
      list(
        'Im Maschinenhandel kaufst du Traktoren mit Sämaschine, Mähdrescher, Kartoffelroder, Traktoren mit Mähwerk, Forst-Harvester und Lieferwagen. Jedes Fahrzeug gibt es in einer Größe; schneller geht es mit mehreren. Bei jeder Maschine steht, wie viele du schon besitzt. Auf dem Hof stehen schon ein Traktor mit Sämaschine, ein Mähdrescher und ein Lieferwagen.',
        'Es gibt keine Handarbeit: Gesät, geerntet, gerodet, gemäht und abgeholzt wird nur von Maschinen, die du einem Feld dauerhaft zuordnest (Abschnitt „Automatik“). Mais, Heu, Gerste, Weizen und Kartoffeln fährt der Lieferwagen von selbst zu Biogasanlagen, Pferdehöfen, Brauerei, Bäckereien und Gemüsehöfen, so wie es deine Verteilung vorsieht.',
        'Die Maschine fährt über die Straßen zum Feld, arbeitet Spur für Spur und kehrt danach zum Hof zurück. Mit „Abbrechen“ im Auswahlfeld rechts holst du sie zurück.',
        'Fahren und Arbeiten kosten nichts, nur das Tanken. Verkaufen kannst du Maschinen nicht.',
      )),
    section('Automatik: Maschinen dauerhaft zuordnen',
      p('Säen und Ernten übernehmen die zugeordneten Maschinen. Wähle ein gepachtetes Feld an. Im Auswahlfeld rechts gibt es den Bereich „Automatik“.'),
      list(
        'Dort ordnest du dem Feld eine Maschine zu, die säen soll, und eine, die erntet (bei Kartoffeln den Kartoffelroder unter „Roden“). In der Liste steht bei jeder Maschine gleich die Auslastung (Balken und Prozent), so siehst du, welche noch Luft hat. Eine Maschine kann mehrere Felder betreuen, sie fährt dann zum nächsten Feld, auf dem etwas zu tun ist.',
        'Die Maschine fährt von selbst los, sobald geerntet, gemäht oder abgeholzt werden kann. Gesät wird, sobald ein Acker brach ist und die Aussaatzeit begonnen hat.',
        'Bei Äckern wählst du im Auswahlfeld unter „Anbau“, welche Frucht dort jedes Jahr wächst. Wählbar ist nur, wofür du die Maschinen hast: eine Sämaschine und zum Ernten einen Mähdrescher, für Kartoffeln einen Kartoffelroder. Gesät wird, sobald das Feld in ihrer Aussaatzeit brach ist. Auf jedem Acker wächst eine Frucht im Jahr; verschiedene Äcker können gleichzeitig verschiedene Früchte tragen.',
        'Das Saatgut musst du selbst kaufen. Fehlt es, bekommst du Post und die Aussaat wartet.',
        'Die Feldübersicht listet alle gepachteten Felder mit Zustand und zeigt, welche per Automatik bewirtschaftet werden und von welcher Maschine.',
        'Im Fuhrpark siehst du alle Maschinen mit ihrer Auslastung (Anteil der letzten 30 Tage, in denen sie im Einsatz war: Arbeit, Fahrt oder Tanken, statt am Hof zu stehen) und die Felder, die ihnen zugeordnet sind. Von dort kannst du ein Feld anzeigen oder die Zuordnung lösen. „Details“ (oder ein Klick auf das Bild) springt zur Maschine auf der Karte und öffnet ihr Auswahlfeld.',
        'Zugeordnete Felder tragen auf der Karte ein Symbol der Maschine. Es geht auch über die Maschine: Maschine anklicken, Feld anklicken und im Menü „Dauerhaft zuordnen“ wählen.',
        'Die Zuordnung hebst du im Auswahlfeld wieder auf („keine Maschine“).',
      )),
    section('Lager, Abnehmer und Lieferung',
      list(
        'Mais, Heu, Gerste, Weizen und Kartoffeln bringen beim Ernten und Mähen kein Geld. Sie kommen ins Lager am Hof (Knopf „Lager“ in der Bauernhofverwaltung), das Heu erst nach dem Trocknen. Raps wird gleich verkauft, Holz erst beim Holzbetrieb bezahlt.',
        `Bezahlt wird erst beim Abnehmer: Mais (${formatEuro(GOODS.mais.pricePerT)} je Tonne) an einer Biogasanlage, Heu (${formatEuro(GOODS.heu.pricePerT)}) bei einem Pferdehof, Gerste in der Brauerei (${formatEuro(GOODS.gerste.pricePerT)}), Weizen in einer Bäckerei (${formatEuro(GOODS.weizen.pricePerT)}), Kartoffeln bei einem Gemüsehof oder Supermarkt (${formatEuro(GOODS.kartoffel.pricePerT)}) und Holz bei einem Holzbetrieb (${formatEuro(GOODS.holz.pricePerT)}).`,
        'Alle Betriebe sind auf der Karte markiert, im Lager-Fenster stehen Name und Adresse der Abnehmer.',
        `Dorthin fährt der Lieferwagen. Einer steht gratis auf dem Hof, weitere gibt es im Maschinenhandel. Er fasst ${MACHINES.lieferwagen.loadT} t und lädt immer nur eine Sorte, zuerst die mit dem größten Vorrat.`,
        'Wohin er liefert, bestimmt deine Verteilung. Er fährt von selbst los, sobald genug im Lager liegt.',
      )),
    section('Verteilung',
      list(
        'Unter „Verteilung“ (in der Verwaltung) legst du für jede Ware fest, welcher Anteil wohin geht: eine Zeile je gekauftem Betrieb, deinem oder dem eines Mitspielers, und eine Zeile „Gemeinde“ für alle unverkauften, die reihum drankommen. Zusammen müssen es 100 % sein; bei 0 % wird die Ware nicht geliefert.',
        'Die Verteilung gilt für alle deine Fahrzeuge und wirkt ab der nächsten Abfahrt. Das Spiel ändert sie nie von selbst. Anfangs geht alles an die Gemeinde.',
        'Kaufst du oder ein Mitspieler einen Betrieb, öffnet sich die Verteilung zum Anpassen. Hast du selbst gekauft, sind dort nur noch deine eigenen Betriebe vorbelegt; das gilt, sobald du „Speichern“ drückst. Betriebe von Mitspielern stehen auf 0 %. Kaufst du die Brauerei, gibt es für Gerste keine Gemeinde mehr: Sie steht dann bei dir auf 100 %. Kauft sie ein Mitspieler, stell deine Gerste auf seine Brauerei, sonst bleibt sie liegen.',
        'Nimmt ein Ziel gerade nichts an (Lager voll, Annahme abgeschaltet, Besitzer kann nicht zahlen), geht die Ladung an die anderen Ziele. Nimmt keines an, bleibt die Ware liegen. Dann meldet sich ein Fenster „Ware bleibt liegen“ mit dem Grund. Sind nur deine eigenen Gaststätten oder Supermärkte eingestellt und voll, wartet die Ware, bis deine Kunden wieder Platz geschaffen haben. Obst bleibt nie liegen: Das kaufen dann Kunden ab Hof.',
      )),
    section('Eigene Betriebe',
      list(
        'Biogasanlagen, Pferdehöfe, Bäckereien, die Brauerei, Gaststätten, Holzbetriebe, Gemüsehöfe, Obsthöfe, den Getränkemarkt und Supermärkte kannst du kaufen: im Rathaus unter „Betriebe“ (dort lässt sich die Liste nach Art filtern) oder mit einem Klick auf den Betrieb in der Karte. Jeder Betrieb gehört nur einem Spieler. Gaststätten gibt es erst, wenn dir eine Bäckerei, die Brauerei oder der Getränkemarkt gehört, den Getränkemarkt erst mit einem eigenen Obsthof.',
        `In deiner Biogasanlage wird aus Mais Biogas, das sofort ins Gasnetz eingespeist und bezahlt wird (${ct(BIOGAS.gasPricePerKwh)} je kWh). In deiner Bäckerei wird aus Weizen Brot, in deiner Brauerei aus Gerste Bier; dabei bringt die Ware selbst kein Geld, erst das verkaufte Produkt.`,
        `Auf deinem Pferdehof kannst du mit Heu Reitstunden anbieten: Jeden Tag werden bis zu ${PFERDEHOF.perDayT.toLocaleString('de-DE')} t aus dem Vorrat verfüttert, und die Reitstunden bringen ${formatEuro(PFERDEHOF.pricePerT)} je verfütterter Tonne. Ins Lager passen ${PFERDEHOF.capT} t; von Oktober bis April wird nicht gemäht, dafür brauchst du Vorrat.`,
        `Im Hofladen deines Gemüsehofs kaufen die Kunden jeden Tag bis zu ${GEMUESEHOF.perDayT.toLocaleString('de-DE')} t Kartoffeln aus dem Vorrat, für ${formatEuro(GEMUESEHOF.pricePerT)} je Tonne. Ins Lager passen ${GEMUESEHOF.capT} t. Beim Kauf ist ein Kartoffelroder dabei.`,
        `Auf deinem Obsthof wachsen Äpfel, Kirschen oder Blaubeeren, im Spiel alle als „Obst“. ${betriebInfo('obsthof')} Ernten musst du nichts. Getränkemarkt und Supermärkte zahlen mehr als die Kunden ab Hof (${formatEuro(GOODS.obst.pricePerT)} je Tonne); wie viel wohin geht, stellst du in der Verteilung ein.`,
        `In deinem Getränkemarkt wird aus Obst Fruchtsaft. ${GETRAENKEMARKT.reserveT} t bleiben immer für die Kunden im Markt stehen (${formatEuro(GETRAENKEMARKT.pricePerT)} je Tonne), den Rest bringt der Lieferwagen zu Gaststätten und Supermärkten. Beim Kauf ist ein Lieferwagen dabei.`,
        `Der Supermarkt ist der teuerste Betrieb (${formatEuro(SUPERMARKT.price)}) und verkauft fünf Waren. ${betriebInfo('supermarkt')} Je mehr verschiedene Waren du lieferst, desto mehr verdienst du.`,
        'In deinem Holzbetrieb wird aus dem angelieferten Holz Brennholz oder Möbel. Beides wird gleich bei der Lieferung verkauft.',
        'Auch Obst, Brot, Bier und Fruchtsaft fährt der Lieferwagen: Er holt sie von selbst in deinem Betrieb ab und bringt sie nach deiner Verteilung zu den Abnehmern. Zu jeder Bäckerei, zur Brauerei und zum Getränkemarkt gehört ein Lieferwagen.',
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
      p(`Tankstellen kannst du kaufen (${formatEuro(TANKSTELLE.price)}, im Rathaus unter „Betriebe“ oder mit einem Klick auf die Tankstelle). An deiner eigenen tankst du für ${formatEuroL(TANKSTELLE.einkaufPerL)} je Liter. An jedem Liter, den Mitspieler oder Autofahrer aus dem Ort dort tanken, verdienst du ${formatEuroL(FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL)}.`)),
    section('Geld',
      p(`Du startest mit etwas Kapital. Das Konto darf bis ${formatEuro(-DISPO_LIMIT)} ins Minus (Dispo). Saatgut lässt sich dann noch kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Ist das Konto zu weit überzogen, wird die Pacht gekündigt.`),
      p('Im Fenster „Statistik“ siehst du, woher das Geld kommt und wohin es geht: Einnahmen je Ware, von Gästen, aus Reitstunden, Hofladen, Obst ab Hof, Getränkemarkt, Supermärkten, Biogas, Brennholz und Möbeln, Strom und Tankstellen, Ausgaben für Pacht, Saatgut, Kraftstoff, Maschinen, Betriebe und Kraftwerke, je Spieljahr oder insgesamt.')),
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
      p('Der Server speichert die Spielwelt laufend. Dein Browser merkt sich deinen Namen, so kommst du beim nächsten Start gleich in deinen Hof zurück.')),
  );
}
