import { BRAUEREI, DISPO_LIMIT, ENERGIE, FERT_MAX_PER_DELIVERY, FERT_PER_HA, FERT_PER_T_MAIS, FERT_YIELD_BONUS, GOODS, RENT_PER_HA_YEAR, SELL_FACTOR } from '../config/balance';
import { formatEuro, formatKwh } from '../core/format';
import { el } from './dom';

const section = (title: string, ...items: (string | Node)[]): HTMLElement =>
  el('section', { class: 'help-section' }, el('h3', {}, title), ...items);
const p = (text: string): HTMLElement => el('p', {}, text);
const list = (...items: string[]): HTMLElement => el('ul', {}, ...items.map((t) => el('li', {}, t)));

/** Inhalt der Anleitung; wird im Startbildschirm und im Spiel verwendet. */
export function helpContent(): HTMLElement {
  return el('div', { class: 'help' },
    section('Worum geht es?',
      p('Du bewirtschaftest einen Hof in der Gemeinde Maisach, zusammen mit bis zu neun Mitspielern an anderen Computern. Beim Start gibst du deinen Namen ein und wählst, in welchem Ort dein Hof liegt: Jedes Dorf und jeder Weiler hat einen Hof in der Nähe, mit zwei Äckern zum Start. Pachte Felder, säe und ernte mit deinen Maschinen und verdiene Geld. Mit dem Gewinn kaufst du Saatgut, größere Maschinen und weitere Felder.')),
    section('Steuerung',
      list(
        'Karte verschieben: mit gedrückter linker Maustaste ziehen oder mit den Pfeiltasten bzw. W, A, S, D.',
        'Zoomen: Mausrad, die Tasten + und − oder die Knöpfe unten links.',
        'Die kleine Karte unten links zeigt die ganze Gemeinde. Ein Klick darauf springt dorthin, „Hof“ zentriert deinen Hof.',
        'Die Zeit läuft für alle gleich schnell (4×, ein Tag dauert zweieinhalb Sekunden) und lässt sich nicht anhalten. Ist kein Spieler verbunden, steht die Welt still.',
        'Esc schließt Fenster, Menüs und die Auswahl.',
      )),
    section('Felder pachten',
      p(`Öffne das Rathaus (Knopf im Menü oder Klick auf das Rathaus-Symbol an der Schulstraße in Maisach). Dort siehst du alle freien Felder, nach Pacht aufsteigend sortiert (das günstigste zuerst). Mit „Zeigen“ springt die Karte hin, „Pachten“ bucht die erste Jahrespacht ab (Acker ${formatEuro(RENT_PER_HA_YEAR.acker)}, Wiese ${formatEuro(RENT_PER_HA_YEAR.wiese)}, Wald ${formatEuro(RENT_PER_HA_YEAR.wald)} je Hektar und Jahr).`),
      p('Die Farben zeigen, was ein Grundstück ist: Acker sind ocker bis braun, Wiesen hellgrün, Wald dunkelgrün mit Bäumen. Blau umrandet sind deine eigenen Felder, rot gefärbt die Felder deiner Mitspieler.'),
      p('Die Pacht läuft unbefristet. Die Jahrespacht wird jedes Jahr am Jahrestag der Pachtung abgebucht. Du kannst sie jederzeit kündigen: Im Auswahlfeld des Feldes oder im Rathaus unter „Meine Pachten“. Sie endet dann am nächsten Jahrestag der Pachtung, bis dahin kannst du das Feld weiter nutzen, und die Kündigung lässt sich zurücknehmen. Danach fällt das Feld an die Gemeinde zurück und was noch wächst, geht verloren. Auch wenn dein Konto für die Jahrespacht zu weit überzogen ist, wird die Pacht beendet.')),
    section('Säen und ernten',
      list(
        'Im Saatgut-Laden kaufst du Saatgut je Hektar. Jede Frucht hat ihre eigene Aussaatzeit. Der Vorrat steht auf dem Knopf „Saatgut“ im Menü. Der Knopf blinkt rot, wenn ein Feld laut Anbauplan jetzt bestellt werden soll und das Saatgut dafür nicht reicht.',
        'Säen geht nur auf brachen Äckern und nur in der Aussaatzeit. Danach wächst die Frucht, bis sie erntereif ist. Du bekommst Post. Wie lange eine Frucht bis zur Reife braucht, siehst du als Mouse-Over im Anbauplan; im Feldpanel läuft die Restzeit mit.',
        'Ernte nicht zu spät: Überreife Frucht bringt weniger Ertrag.',
        'Wiesen kannst du von Mai bis September mähen, Wald lässt sich abholzen und wächst in etwa drei Jahren nach.',
      )),
    section('Maschinen',
      list(
        'Beim Maschinenhändler kaufst du Traktoren mit Sämaschine, Mähdrescher, Traktoren mit Mähwerk und Forst-Harvester, jeweils in klein und groß. Auf dem Hof stehen schon ein kleiner Traktor, ein kleiner Mähdrescher und ein Traktor mit Anhänger.',
        'Es gibt keine Handarbeit: Gesät, geerntet, gemäht, abgeholzt und gedüngt wird nur von Maschinen, die du einem Feld dauerhaft zuordnest (Abschnitt „Automatik“). Mais, Gerste und Weizen werden von selbst zu Biogasanlagen, Brauerei und Bäckereien gefahren, die du dem Traktor mit Anhänger als Ziel gibst.',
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
        'Mais, Gerste und Weizen bringen beim Ernten kein Geld. Der Mähdrescher bringt sie ins Lager am Hof (Knopf „Lager“ im Menü). Raps, Gras und Holz werden gleich verkauft.',
        `Bezahlt wird erst beim Abnehmer: Mais an einer Biogasanlage (${formatEuro(GOODS.mais.pricePerT)} je Tonne), Gerste in der Brauerei (${formatEuro(GOODS.gerste.pricePerT)}) und Weizen in einer Bäckerei (${formatEuro(GOODS.weizen.pricePerT)}).`,
        'In Maisach gibt es zwei Biogasanlagen (Zötzelhofen, Frauenberg), die Brauerei Maisach und sechs Bäckereien. Alle sind auf der Karte markiert, im Lager-Fenster stehen Name und Adresse.',
        'Dorthin fährt der Traktor mit Anhänger. Einer steht gratis auf dem Hof, weitere gibt es beim Maschinenhändler. Ein Anhänger fasst 12 t und lädt immer nur eine Sorte, zuerst die mit dem größten Vorrat.',
        'Im Auswahlfeld des Traktors legst du fest, welche Abnehmer er beliefert. Sind mehrere einer Art angehakt, fährt er immer abwechselnd. Er fährt von selbst los, sobald genug im Lager liegt.',
        `Bei der Biogasanlage kannst du Dünger mitnehmen: ${FERT_PER_T_MAIS * 100} % der gelieferten Menge, aber höchstens ${FERT_MAX_PER_DELIVERY} t je Fahrt. Er kommt ins Düngerlager am Hof.`,
      )),
    section('Eigene Brauerei und Bier',
      list(
        `Mit genug Geld kannst du die Brauerei Maisach kaufen (${formatEuro(BRAUEREI.price)}): Brauerei auf der Karte anklicken, „Brauerei kaufen“. Ein Kühllaster ist im Preis enthalten.`,
        `Gerste, die du jetzt bei der Brauerei ablieferst, bringt kein Geld mehr, sondern wird zu Bier: aus 1 t Gerste werden ${BRAUEREI.bierPerTGerste} t Bier. Es lagert in der Brauerei (Anzeige „B“ im Lager).`,
        `Den Rest erledigt der Kühllaster von selbst: Er fährt zur Brauerei, lädt dort Bier und bringt es zu den Gaststätten in Maisach (${formatEuro(GOODS.bier.pricePerT)} je Tonne, 15 Stück). Im Auswahlfeld des Kühllasters wählst du, welche er beliefert, je Art abwechselnd.`,
        'Weitere Kühllaster gibt es dann beim Maschinenhändler.',
      )),
    section('Energie und Strom',
      list(
        'Links oben schaltest du zwischen „Bauernhofverwaltung“ und „Energie“ um. In der Energie-Ansicht gibt es „Strom“ (Lager, Erzeugung, Verbrauch) und „Kraftwerke“ (kaufen und ansehen).',
        'Bäckereien und die Brauerei brauchen Strom für Brot und Bier: ' + `${ENERGIE.kwhPerT.baeckerei} kWh je Tonne Weizen, ${ENERGIE.kwhPerT.brauerei} kWh je Tonne Gerste, bei jeder Lieferung.`,
        'Zum Start gehört dir ein kleines Solarfeld in der Nähe deines Hofs. Weitere Solarfelder und das Windkraftwerk stehen an echten Standorten in der Gemeinde und lassen sich kaufen (Kraftwerk auf der Karte anklicken). Solar liefert im Sommer viel, Wind eher im Winter. Die Anlagen sind für das Spiel verkleinert.',
        'Am Kraftwerk stellst du mit Reglern ein, wer wie viel Strom bekommt. Der zugeteilte Anteil kommt ohne Verlust beim Abnehmer an (bis zu ' + `${formatKwh(ENERGIE.accountCapKwh)}` + ' Vorrat je Abnehmer). Der Rest geht ins Stromlager, dabei gehen ' + `${Math.round(ENERGIE.storeLoss * 100)} %` + ' verloren. Das Stromlager lässt sich um Module erweitern.',
        `Bei einer Lieferung wird erst der zugeteilte Strom des Abnehmers verbraucht, dann das Stromlager. Fehlt noch Strom, kaufst du ihn im Netz zu: ${(ENERGIE.gridPricePerKwh * 100).toFixed(0)} ct je kWh, das Geld wird gleich abgebucht. Was im Lager nicht mehr Platz hat, wird eingespeist und bringt ${(ENERGIE.feedInPricePerKwh * 100).toFixed(0)} ct je kWh.`,
      )),
    section('Düngen',
      p(`Der Traktor mit Anhänger bringt Dünger auch auf die Felder: ${FERT_PER_HA} t je Hektar, auf einen Acker, auf dem gerade etwas wächst. Das steigert den Ertrag dieser Ernte um ${Math.round((FERT_YIELD_BONUS - 1) * 100)} %. Dazu ordnest du dem Feld den Traktor über „Automatik“ im Auswahlfeld des Feldes zu („Düngen“). Er düngt, sobald Dünger im Lager liegt und etwas wächst.`)),
    section('Tanken',
      p('Jede Maschine hat einen Tank, der beim Fahren und noch stärker bei der Feldarbeit leer wird. Den Füllstand siehst du im Auswahlfeld und im Fuhrpark. Ist der Tank leer, fährt die Maschine von selbst zur nächsten Tankstelle in Maisach, tankt voll und setzt ihre Arbeit an der Stelle fort, wo sie aufgehört hat. Der Kraftstoff kostet Geld. Die Tankstellen sind auf der Karte eingezeichnet und im Fuhrpark aufgelistet.')),
    section('Geld',
      p(`Du startest mit etwas Kapital. Das Konto darf bis ${formatEuro(-DISPO_LIMIT)} ins Minus (Dispo). Saatgut lässt sich dann noch kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Ist das Konto zu weit überzogen, wird die Pacht gekündigt.`),
      p('Im Fenster „Statistik“ siehst du, woher das Geld kommt und wohin es geht: Einnahmen je Frucht (Weizen, Gerste, Mais, Raps), Gras, Holz und Maschinenverkauf, Ausgaben für Pacht, Saatgut, Kraftstoff und Maschinen, je Spieljahr oder insgesamt.')),
    section('Mehrspieler und Auswertung',
      list(
        'Jeder Spieler hat einen eigenen Hof, eigene Felder und eigene Maschinen. Ein Feld, die Brauerei und jedes Kraftwerk gehören immer nur einem Spieler; was ein Mitspieler besitzt, kannst du nicht pachten oder kaufen.',
        'Die Maschinen deiner Mitspieler siehst du blass auf der Karte, ihre Felder sind rot. Alles wird laufend abgeglichen.',
        'Im Fenster „Auswertung“ vergleichst du alle Spieler nach Vermögen (Geld plus Wert von Maschinen, Kraftwerken, Brauerei, Lager und Saatgut). Oben in der Leiste steht der beste Konkurrent.',
        'Wer die Verbindung verliert, kann mit demselben Browser zurückkehren. Wer 30 Minuten getrennt ist, scheidet aus: Hof, Felder, Brauerei und Kraftwerke werden wieder frei, wer danach zurückkommt, fängt neu an. Über „Spiel verlassen“ in den Einstellungen gibst du alles sofort frei.',
      )),
    section('Speichern',
      p('Der Server speichert die Spielwelt laufend. Dein Browser merkt sich deinen Namen, so kommst du beim nächsten Start gleich in deinen Hof zurück.')),
  );
}
