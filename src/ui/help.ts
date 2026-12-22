import {
  BETRIEB_PRICE, BUYERS, BUYER_KINDS, CROPS, DISPO_LIMIT, ENERGIE, FERT_MAX_PER_DELIVERY, FERT_PER_HA, FERT_PER_T, FERT_YIELD_BONUS,
  GASTSTAETTE, GOODS, GOOD_IDS, RENT_PER_HA_YEAR, SELL_FACTOR, VERARBEITUNG, WALD,
} from '../config/balance';
import { formatEuro, formatKwh } from '../core/format';
import { el, svgNode } from './dom';
import { betriebInfo } from './labels';

const section = (title: string, ...items: (string | Node)[]): HTMLElement =>
  el('section', { class: 'help-section' }, el('h3', {}, title), ...items);
const p = (text: string): HTMLElement => el('p', {}, text);
const list = (...items: string[]): HTMLElement => el('ul', {}, ...items.map((t) => el('li', {}, t)));
const table = (head: string[], rows: string[][]): HTMLElement =>
  el('table', { class: 'prices' },
    el('tr', {}, ...head.map((h) => el('th', {}, h))),
    ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c)))));

const ct = (euro: number): string => `${(euro * 100).toFixed(0)} ct`;

/** Schaubild der Warenketten mit Preisen; alle Werte aus der Konfiguration. */
function chainDiagram(): SVGSVGElement {
  const svg = svgNode('svg', { viewBox: '0 0 1040 500', class: 'chains', role: 'img', 'aria-label': 'Schaubild der Warenketten mit Preisen' });
  const marker = svgNode('marker', { id: 'chain-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' });
  marker.appendChild(svgNode('path', { d: 'M0 0L10 5L0 10Z', fill: '#4a3b28' }));
  const defs = svgNode('defs', {});
  defs.appendChild(marker);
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

  // Stromleitung zuerst: die Kästen verdecken sie
  svg.appendChild(svgNode('line', { x1: 420, y1: 225, x2: 890, y2: 225, stroke: '#2f5fa8', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
  for (const x of [445, 650, 860]) text(x, 217, 'Strom', 14, '#2f5fa8');

  box(250, 20, 580, 60, 'Acker');
  box(20, 180, 100, 60, 'Wiese');
  box(250, 180, 170, 60, 'Biogasanlage', formatEuro(BETRIEB_PRICE.biogas));
  box(470, 180, 150, 60, 'Bäckerei', formatEuro(BETRIEB_PRICE.baeckerei));
  box(680, 180, 150, 60, 'Brauerei', formatEuro(BETRIEB_PRICE.brauerei));
  box(890, 180, 130, 60, 'Solar / Wind', `ab ${formatEuro(ENERGIE.pricePerKw.solar)}/kW`);
  box(470, 330, 360, 50, `Gaststätte (${formatEuro(BETRIEB_PRICE.gaststaette)})`);
  box(890, 330, 130, 50, 'Stromnetz');
  box(470, 440, 360, 50, 'Gäste');

  arrow(280, 80, 280, 178, priced('mais'), 274, 135, 'end');
  arrow(390, 180, 390, 82, 'Dünger (Gärrest)', 396, 135);
  arrow(545, 80, 545, 178, priced('weizen'), 551, 135);
  arrow(755, 80, 755, 178, priced('gerste'), 761, 135);
  arrow(120, 210, 248, 210, priced('gras'), 185, 200, 'middle');
  arrow(545, 240, 545, 328, priced('brot'), 551, 290);
  arrow(755, 240, 755, 328, priced('bier'), 761, 290);
  arrow(650, 380, 650, 438, `Bier ${formatEuro(GASTSTAETTE.guestPricePerT.bier!)}/t · Brot ${formatEuro(GASTSTAETTE.guestPricePerT.brot!)}/t`, 656, 415);
  arrow(955, 240, 955, 328, `${ENERGIE.feedInPricePerKwh.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €/kWh`, 949, 290, 'end');
  return svg;
}

function chainSection(): HTMLElement {
  const goods = GOOD_IDS.map((g) => [GOODS[g].name, BUYERS[GOODS[g].buyer].plural, formatEuro(GOODS[g].pricePerT)]);
  return section('Warenketten und Preise',
    chainDiagram(),
    list(
      'Mais und Gras → Biogasanlage → Strom ins Stromlager, der Gärrest kommt als Dünger zurück auf die Felder.',
      'Weizen → Bäckerei → Brot → Gaststätte → Gäste.',
      'Gerste → Brauerei → Bier → Gaststätte → Gäste.',
      'Solarfelder und Windkraft → Strom für Bäckereien und Brauerei; Überschuss geht ins Stromlager und ins Netz.',
      'Lieferst du an einen Betrieb, der dir nicht gehört, wirst du gleich bezahlt: vom Mitspieler, dem er gehört, sonst von der Gemeinde. Lieferst du in deinen eigenen Betrieb, verdienst du erst, wenn das Produkt verkauft ist. Jeder Besitzer kann die Annahme von Mitspielern abschalten.',
      'Alle Preise sind fest.',
    ),
    table(['Ware', 'Abnehmer', 'Preis je t'], [
      ...goods,
      ['Raps', 'beim Ernten verkauft', formatEuro(CROPS.raps.pricePerT!)],
      ['Holz', 'beim Abholzen verkauft', `${formatEuro(WALD.pricePerFm)} je fm`],
    ]),
    table(['Betrieb', 'Kaufpreis', 'Verarbeitung'], [
      ...BUYER_KINDS.map((k) => [BUYERS[k].name, formatEuro(BETRIEB_PRICE[k]), betriebInfo(k)]),
      ['Kraftwerke', `je kW: Solar ${formatEuro(ENERGIE.pricePerKw.solar)}, Wind ${formatEuro(ENERGIE.pricePerKw.wind)}`, 'erzeugen Strom'],
    ]),
    p(`Strom: Netzstrom kostet ${ct(ENERGIE.gridPricePerKwh)} je kWh, Einspeisung bringt ${ct(ENERGIE.feedInPricePerKwh)}, an Betriebe von Mitspielern verkauft bringt er ${ct(ENERGIE.salePricePerKwh)}.`));
}

/** Inhalt der Anleitung; wird im Startbildschirm und im Spiel verwendet. */
export function helpContent(): HTMLElement {
  return el('div', { class: 'help' },
    section('Worum geht es?',
      p('Du bewirtschaftest einen Hof in der Gemeinde Maisach, zusammen mit bis zu neun Mitspielern an anderen Computern. Beim Start gibst du deinen Namen ein und wählst, in welchem Ort dein Hof liegt: Jedes Dorf und jeder Weiler hat einen Hof in der Nähe, mit zwei Äckern zum Start. Pachte Felder, säe und ernte mit deinen Maschinen und verdiene Geld. Mit dem Gewinn kaufst du Saatgut, größere Maschinen, weitere Felder, Betriebe und Kraftwerke.')),
    chainSection(),
    section('Steuerung',
      list(
        'Karte verschieben: mit gedrückter linker Maustaste ziehen oder mit den Pfeiltasten bzw. W, A, S, D.',
        'Zoomen: Mausrad, die Tasten + und − oder die Knöpfe an der kleinen Karte.',
        'Das Karten-Symbol unten links klappt die kleine Karte auf und zu. Sie zeigt die ganze Gemeinde: Ein Klick darauf springt dorthin, „Hof“ zentriert deinen Hof.',
        'Links oben liegen die Symbole für Bauernhofverwaltung (Scheune), Energieverwaltung (Blitz), Statistik, Auswertung und Postfach. Ein Klick auf Scheune oder Blitz klappt das Menü auf, ein zweiter wieder zu.',
        'Die Zeit läuft für alle gleich schnell (4×, ein Tag dauert zweieinhalb Sekunden) und lässt sich nicht anhalten. Ist kein Spieler verbunden, steht die Welt still.',
        'Esc schließt Fenster, Menüs und die Auswahl.',
      )),
    section('Felder pachten',
      p(`Öffne das Rathaus (Knopf in der Bauernhofverwaltung oder Klick auf das Rathaus-Symbol an der Schulstraße in Maisach). Dort siehst du alle freien Felder, nach Pacht aufsteigend sortiert (das günstigste zuerst). Mit „Zeigen“ springt die Karte hin, „Pachten“ bucht die erste Jahrespacht ab (Acker ${formatEuro(RENT_PER_HA_YEAR.acker)}, Wiese ${formatEuro(RENT_PER_HA_YEAR.wiese)}, Wald ${formatEuro(RENT_PER_HA_YEAR.wald)} je Hektar und Jahr).`),
      p('Die Farben zeigen, was ein Grundstück ist: Acker sind ocker bis braun, Wiesen hellgrün, Wald dunkelgrün mit Bäumen. Blau umrandet sind deine eigenen Felder, rot gefärbt die Felder deiner Mitspieler.'),
      p('Die Pacht läuft unbefristet. Die Jahrespacht wird jedes Jahr am Jahrestag der Pachtung abgebucht. Du kannst sie jederzeit kündigen: Im Auswahlfeld des Feldes oder im Rathaus unter „Meine Pachten“. Sie endet dann am nächsten Jahrestag der Pachtung, bis dahin kannst du das Feld weiter nutzen, und die Kündigung lässt sich zurücknehmen. Danach fällt das Feld an die Gemeinde zurück und was noch wächst, geht verloren. Auch wenn dein Konto für die Jahrespacht zu weit überzogen ist, wird die Pacht beendet.')),
    section('Säen und ernten',
      list(
        'Im Saatgut-Laden kaufst du Saatgut je Hektar. Jede Frucht hat ihre eigene Aussaatzeit. Der Vorrat steht auf dem Knopf „Saatgut“ in der Bauernhofverwaltung. Der Knopf und das Scheunen-Symbol blinken rot, wenn ein Feld laut Anbauplan jetzt bestellt werden soll und das Saatgut dafür nicht reicht.',
        'Säen geht nur auf brachen Äckern und nur in der Aussaatzeit. Danach wächst die Frucht, bis sie erntereif ist. Du bekommst Post. Wie lange eine Frucht bis zur Reife braucht, siehst du als Mouse-Over im Anbauplan; im Feldpanel läuft die Restzeit mit.',
        'Ernte nicht zu spät: Überreife Frucht bringt weniger Ertrag.',
        'Wiesen kannst du von Mai bis September mähen, das Gras kommt ins Lager am Hof. Wald lässt sich abholzen und wächst in etwa drei Jahren nach.',
      )),
    section('Maschinen',
      list(
        'Beim Maschinenhändler kaufst du Traktoren mit Sämaschine, Mähdrescher, Traktoren mit Mähwerk und Forst-Harvester, jeweils in klein und groß. Auf dem Hof stehen schon ein kleiner Traktor, ein kleiner Mähdrescher und ein Traktor mit Anhänger.',
        'Es gibt keine Handarbeit: Gesät, geerntet, gemäht, abgeholzt und gedüngt wird nur von Maschinen, die du einem Feld dauerhaft zuordnest (Abschnitt „Automatik“). Mais, Gras, Gerste und Weizen werden von selbst zu Biogasanlagen, Brauerei und Bäckereien gefahren, die du dem Traktor mit Anhänger als Ziel gibst.',
        'Die Maschine fährt über die Straßen zum Feld, arbeitet Spur für Spur und kehrt danach zum Hof zurück. Mit „Abbrechen“ im Auswahlfeld rechts holst du sie zurück.',
        `Fahren und Arbeiten kosten nichts, nur das Tanken. Verkaufen kannst du eine Maschine nur am Hof, zum halben Preis (${Math.round(SELL_FACTOR * 100)} %).`,
      )),
    section('Automatik: Maschinen dauerhaft zuordnen',
      p('Säen und Ernten übernehmen die zugeordneten Maschinen. Wähle ein gepachtetes Feld an. Im Auswahlfeld rechts gibt es den Bereich „Automatik“.'),
      list(
        'Dort ordnest du dem Feld eine Maschine zu, die säen soll, eine, die düngt, und eine, die erntet. In der Liste steht bei jeder Maschine gleich die Auslastung (Balken und Prozent), so siehst du, welche noch Luft hat. Eine Maschine kann mehrere Felder betreuen, sie fährt dann zum nächsten Feld, auf dem etwas zu tun ist.',
        'Die Maschine fährt von selbst los, sobald geerntet, gemäht oder abgeholzt werden kann. Gesät wird, sobald ein Acker brach ist und die Aussaatzeit begonnen hat.',
        'Bei Äckern legst du im Anbauplan fest, was gesät wird (Fruchtwechsel). Das Kuchendiagramm hat zwölf Monate: Tippe einen Monat an und wähle die Frucht, die dann gesät wird, sobald das Feld brach ist. Das Feld ist dann gleich bis zur Erntezeit belegt (helle Stücke, E = Erntemonat). Der Plan wiederholt sich jedes Jahr. Freie Monate kannst du jederzeit später verplanen, solange sie nicht von einer anderen Frucht belegt sind. Optional lässt sich die Fruchtfolge um zwei Jahre erweitern (Knopf „Fruchtfolge über 3 Jahre aktivieren“): Dann hat jedes der drei Jahre seinen eigenen Plan, sie laufen reihum und wiederholen sich. Anbau, der über den Jahreswechsel wächst, belegt auch Monate des nächsten Planjahres.',
        'Das Saatgut musst du selbst kaufen. Fehlt es, bekommst du Post und die Aussaat wartet.',
        'Die Feldübersicht listet alle gepachteten Felder mit Zustand und zeigt, welche per Automatik bewirtschaftet werden und von welcher Maschine.',
        'Im Fuhrpark siehst du alle Maschinen mit ihrer Auslastung (Anteil der letzten 30 Tage, in denen sie im Einsatz war: Arbeit, Fahrt oder Tanken, statt am Hof zu stehen) und die Felder, die ihnen zugeordnet sind. Von dort kannst du ein Feld anzeigen oder die Zuordnung lösen. „Details“ (oder ein Klick auf das Bild) springt zur Maschine auf der Karte und öffnet ihr Auswahlfeld.',
        'Zugeordnete Felder tragen auf der Karte ein Symbol der Maschine. Es geht auch über die Maschine: Maschine anklicken, Feld anklicken und im Menü „Dauerhaft zuordnen“ wählen.',
        'Die Zuordnung hebst du im Auswahlfeld wieder auf („keine Maschine“).',
      )),
    section('Lager, Abnehmer und Lieferung',
      list(
        'Mais, Gras, Gerste und Weizen bringen beim Ernten und Mähen kein Geld. Mähdrescher und Mähwerk bringen sie ins Lager am Hof (Knopf „Lager“ in der Bauernhofverwaltung). Raps und Holz werden gleich verkauft.',
        `Bezahlt wird erst beim Abnehmer: Mais (${formatEuro(GOODS.mais.pricePerT)} je Tonne) und Gras (${formatEuro(GOODS.gras.pricePerT)}) an einer Biogasanlage, Gerste in der Brauerei (${formatEuro(GOODS.gerste.pricePerT)}) und Weizen in einer Bäckerei (${formatEuro(GOODS.weizen.pricePerT)}). Strom kostet dich eine Lieferung dabei nicht.`,
        'Biogasanlagen, Brauerei, Bäckereien und Gaststätten sind auf der Karte markiert, im Lager-Fenster stehen Name und Adresse.',
        'Dorthin fährt der Traktor mit Anhänger. Einer steht gratis auf dem Hof, weitere gibt es beim Maschinenhändler. Ein Anhänger fasst 12 t und lädt immer nur eine Sorte, zuerst die mit dem größten Vorrat.',
        'Im Auswahlfeld des Traktors legst du fest, welche Abnehmer er beliefert. Sind mehrere einer Art angehakt, fährt er immer abwechselnd. Er fährt von selbst los, sobald genug im Lager liegt.',
        `Bei der Biogasanlage kannst du Dünger mitnehmen: ${FERT_PER_T * 100} % der gelieferten Menge, aber höchstens ${FERT_MAX_PER_DELIVERY} t je Fahrt. Er kommt ins Düngerlager am Hof. An der Biogasanlage eines Mitspielers gibt es keinen Dünger, der Gärrest bleibt bei ihm.`,
      )),
    section('Eigene Betriebe',
      list(
        'Biogasanlagen, Bäckereien, die Brauerei und Gaststätten kannst du kaufen: im Rathaus unter „Betriebe“ oder mit einem Klick auf den Betrieb in der Karte. Jeder Betrieb gehört nur einem Spieler.',
        `In deiner Biogasanlage wird aus Mais und Gras Strom. In deiner Bäckerei wird aus Weizen Brot (${VERARBEITUNG.baeckerei.kwhPerT} kWh je t), in deiner Brauerei aus Gerste Bier (${VERARBEITUNG.brauerei.kwhPerT} kWh je t). Die Ware selbst bringt dabei kein Geld mehr.`,
        'Brot und Bier fährt der Kühllaster: Er holt sie von selbst in deinem Betrieb ab und bringt sie zu den Gaststätten, die du in seinem Auswahlfeld ankreuzt. Zur Brauerei gehört ein Kühllaster, weitere (oder der erste für die Bäckerei) gibt es beim Maschinenhändler.',
        `In deiner eigenen Gaststätte kaufen die Gäste jeden Tag aus dem Vorrat und bringen mehr als eine Gaststätte, die dir nicht gehört. Je Ware passen ${GASTSTAETTE.capT} t ins Lager, ein volles Lager nimmt nichts mehr an.`,
        'Im Auswahlfeld deines Betriebs schaltest du „Lieferungen und Strom von Mitspielern annehmen“ ein oder aus. Lieferungen von Mitspielern bezahlst du zum festen Preis von deinem Konto und verarbeitest die Ware selbst.',
      )),
    section('Energie und Strom',
      list(
        'In der Energieverwaltung (Blitz-Symbol links oben) gibt es „Strom“ (Lager, Erzeugung, Verbrauch) und „Kraftwerke“ (kaufen und ansehen).',
        `Nur eigene Bäckereien und die eigene Brauerei brauchen Strom: ${VERARBEITUNG.baeckerei.kwhPerT} kWh je Tonne Weizen, ${VERARBEITUNG.brauerei.kwhPerT} kWh je Tonne Gerste.`,
        'Zum Start gehört dir kein Kraftwerk. Solarfelder und das Windkraftwerk stehen an echten Standorten in der Gemeinde und lassen sich kaufen (Kraftwerk auf der Karte anklicken). Solar liefert im Sommer viel, Wind eher im Winter. Die Anlagen sind für das Spiel verkleinert.',
        'Am Kraftwerk stellst du mit Reglern ein, wer wie viel Strom bekommt. Der zugeteilte Anteil kommt ohne Verlust beim Betrieb an (bis zu ' + `${formatKwh(ENERGIE.accountCapKwh)}` + ' Vorrat je Betrieb). Der Rest geht ins Stromlager, dabei gehen ' + `${Math.round(ENERGIE.storeLoss * 100)} %` + ' verloren. Das Stromlager lässt sich um Module erweitern.',
        `Du kannst einen Anteil auch an die Bäckerei oder Brauerei eines Mitspielers leiten, wenn er die Annahme eingeschaltet hat: Er bezahlt ${ct(ENERGIE.salePricePerKwh)} je kWh.`,
        'Der Strom deiner Biogasanlage geht ohne Verlust ins Stromlager.',
        `Bei einer Lieferung in deinen Betrieb wird erst sein zugeteilter Strom verbraucht, dann das Stromlager. Fehlt noch Strom, kaufst du ihn im Netz zu: ${ct(ENERGIE.gridPricePerKwh)} je kWh, das Geld wird gleich abgebucht. Was im Lager nicht mehr Platz hat, wird eingespeist und bringt ${ct(ENERGIE.feedInPricePerKwh)} je kWh.`,
      )),
    section('Düngen',
      p(`Der Traktor mit Anhänger bringt Dünger auch auf die Felder: ${FERT_PER_HA} t je Hektar, auf einen Acker, auf dem gerade etwas wächst. Das steigert den Ertrag dieser Ernte um ${Math.round((FERT_YIELD_BONUS - 1) * 100)} %. Dazu ordnest du dem Feld den Traktor über „Automatik“ im Auswahlfeld des Feldes zu („Düngen“). Er düngt, sobald Dünger im Lager liegt und etwas wächst.`)),
    section('Tanken',
      p('Jede Maschine hat einen Tank, der beim Fahren und noch stärker bei der Feldarbeit leer wird. Den Füllstand siehst du im Auswahlfeld und im Fuhrpark. Ist der Tank leer, fährt die Maschine von selbst zur nächsten Tankstelle in Maisach, tankt voll und setzt ihre Arbeit an der Stelle fort, wo sie aufgehört hat. Der Kraftstoff kostet Geld. Die Tankstellen sind auf der Karte eingezeichnet und im Fuhrpark aufgelistet.')),
    section('Geld',
      p(`Du startest mit etwas Kapital. Das Konto darf bis ${formatEuro(-DISPO_LIMIT)} ins Minus (Dispo). Saatgut lässt sich dann noch kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Ist das Konto zu weit überzogen, wird die Pacht gekündigt.`),
      p('Im Fenster „Statistik“ siehst du, woher das Geld kommt und wohin es geht: Einnahmen je Ware, von Gästen, aus Strom und Maschinenverkauf, Ausgaben für Pacht, Saatgut, Kraftstoff, Maschinen, Betriebe und Strom, je Spieljahr oder insgesamt.')),
    section('Mehrspieler und Auswertung',
      list(
        'Nach der Anmeldung landest du im Warteraum. Dort stehen alle, die mitspielen wollen. Die Runde beginnt, sobald alle auf „Start“ gedrückt haben. Während eine Runde läuft, kann niemand neu dazukommen.',
        'Jeder Spieler hat einen eigenen Hof, eigene Felder und eigene Maschinen. Jedes Feld, jeder Betrieb und jedes Kraftwerk gehört immer nur einem Spieler; was ein Mitspieler besitzt, kannst du nicht pachten oder kaufen.',
        'Die Maschinen deiner Mitspieler siehst du blass auf der Karte, ihre Felder sind rot. Alles wird laufend abgeglichen.',
        'Im Fenster „Auswertung“ vergleichst du alle Spieler nach Vermögen (Geld plus Wert von Maschinen, Kraftwerken, Betrieben, Lager und Saatgut). Oben in der Leiste steht der beste Konkurrent.',
        'Wer die Verbindung verliert, kann mit demselben Browser zurückkehren. Wer 30 Minuten getrennt ist, scheidet aus: Hof, Felder, Betriebe und Kraftwerke werden wieder frei. Über „Spiel verlassen“ in den Einstellungen gibst du alles sofort frei.',
        'Jeder Spieler kann in den Einstellungen mit „Spiel für alle beenden“ die Runde beenden (mit zweifacher Rückfrage). Alle sehen, wer beendet hat, und die Schlusswertung. Danach beginnt eine neue Runde im Warteraum.',
      )),
    section('Speichern',
      p('Der Server speichert die Spielwelt laufend. Dein Browser merkt sich deinen Namen, so kommst du beim nächsten Start gleich in deinen Hof zurück.')),
  );
}
