import { DISPO_LIMIT, LEASE_DAYS, RENT_PER_HA_YEAR, SELL_FACTOR } from '../config/balance';
import { formatEuro } from '../core/format';
import { el } from './dom';

const section = (title: string, ...items: (string | Node)[]): HTMLElement =>
  el('section', { class: 'help-section' }, el('h3', {}, title), ...items);
const p = (text: string): HTMLElement => el('p', {}, text);
const list = (...items: string[]): HTMLElement => el('ul', {}, ...items.map((t) => el('li', {}, t)));

/** Inhalt der Anleitung; wird im Startbildschirm und im Spiel verwendet. */
export function helpContent(): HTMLElement {
  const years = LEASE_DAYS / 360;
  return el('div', { class: 'help' },
    section('Worum geht es?',
      p('Du bewirtschaftest einen Hof in der Gemeinde Maisach. Pachte Felder, säe und ernte mit deinen Maschinen und verdiene Geld. Mit dem Gewinn kaufst du Saatgut, größere Maschinen und weitere Felder.')),
    section('Steuerung',
      list(
        'Karte verschieben: mit gedrückter linker Maustaste ziehen oder mit den Pfeiltasten bzw. W, A, S, D.',
        'Zoomen: Mausrad, die Tasten + und − oder die Knöpfe unten links.',
        'Die kleine Karte unten links zeigt die ganze Gemeinde. Ein Klick darauf springt dorthin, „Hof“ zentriert deinen Hof.',
        'Leertaste: Pause. Oben stellst du die Geschwindigkeit ein (1×, 2×, 4×, 10×). Ein Tag dauert bei 1× zehn Sekunden.',
        'Esc schließt Fenster, Menüs und die Auswahl.',
      )),
    section('Felder pachten',
      p(`Öffne das Rathaus. Dort siehst du alle freien Felder, nach Entfernung zum Hof sortiert. Mit „Zeigen“ springt die Karte hin, „Pachten“ bucht die erste Jahrespacht ab (Acker ${formatEuro(RENT_PER_HA_YEAR.acker)}, Wiese ${formatEuro(RENT_PER_HA_YEAR.wiese)}, Wald ${formatEuro(RENT_PER_HA_YEAR.wald)} je Hektar und Jahr).`),
      p('Die Farben zeigen, was ein Grundstück ist: Acker sind ocker bis braun, Wiesen hellgrün, Wald dunkelgrün mit Bäumen. Blau umrandet sind deine eigenen Felder.'),
      p(`Eine Pacht läuft ${years} Jahre. Vor dem Ablauf bekommst du Post und kannst verlängern. Danach fällt das Feld an die Gemeinde zurück.`)),
    section('Säen und ernten',
      list(
        'Im Saatgut-Laden kaufst du Saatgut je Hektar. Jede Frucht hat ihre eigene Aussaatzeit.',
        'Säen geht nur auf brachen Äckern und nur in der Aussaatzeit. Danach wächst die Frucht, bis sie erntereif ist. Du bekommst Post.',
        'Ernte nicht zu spät: Überreife Frucht bringt weniger Ertrag.',
        'Wiesen kannst du von Mai bis September mähen, Wald lässt sich abholzen und wächst in etwa drei Jahren nach.',
      )),
    section('Maschinen von Hand einsetzen',
      list(
        'Beim Maschinenhändler kaufst du Traktoren mit Sämaschine, Mähdrescher, Traktoren mit Mähwerk und Forst-Harvester, jeweils in klein und groß. Auf dem Hof stehen schon ein kleiner Traktor und ein kleiner Mähdrescher.',
        'Klicke eine Maschine an und danach eines deiner Felder. Es erscheint ein Menü mit den möglichen Aufgaben.',
        'Die Maschine fährt über die Straßen zum Feld, arbeitet Spur für Spur und kehrt danach zum Hof zurück. Mit „Abbrechen“ im Auswahlfeld rechts holst du sie zurück.',
        `Unterwegs kostet jede Maschine Betriebskosten je Tag. Verkaufen kannst du sie nur am Hof, zum halben Preis (${Math.round(SELL_FACTOR * 100)} %).`,
      )),
    section('Automatik: Maschinen dauerhaft zuordnen',
      p('Du musst nicht jeden Auftrag selbst vergeben. Wähle ein gepachtetes Feld an. Im Auswahlfeld rechts gibt es den Bereich „Automatik“.'),
      list(
        'Dort ordnest du dem Feld eine Maschine zu, die säen soll, und eine, die erntet. Eine Maschine kann mehrere Felder betreuen, sie fährt dann zum nächsten Feld, auf dem etwas zu tun ist.',
        'Die Maschine fährt von selbst los, sobald geerntet, gemäht oder abgeholzt werden kann. Gesät wird, sobald ein Acker brach ist und die Aussaatzeit begonnen hat.',
        'Bei Äckern legst du im Anbauplan fest, was gesät wird (Fruchtwechsel). Das Kuchendiagramm hat zwölf Monate: Tippe einen Monat an und wähle die Frucht, die dann gesät wird, sobald das Feld brach ist. Das Feld ist dann gleich bis zur Erntezeit belegt (helle Stücke, E = Erntemonat). Der Plan wiederholt sich jedes Jahr. Freie Monate kannst du jederzeit später verplanen, solange sie nicht von einer anderen Frucht belegt sind.',
        'Das Saatgut musst du selbst kaufen. Fehlt es, bekommst du Post und die Aussaat wartet.',
        'Im Fuhrpark siehst du alle Maschinen und die Felder, die ihnen zugeordnet sind. Von dort kannst du ein Feld anzeigen oder die Zuordnung lösen.',
        'Zugeordnete Felder tragen auf der Karte ein Symbol der Maschine. Es geht auch über die Maschine: Maschine anklicken, Feld anklicken und im Menü „Dauerhaft“ wählen.',
        'Die Zuordnung hebst du im Auswahlfeld wieder auf („von Hand“).',
      )),
    section('Tanken',
      p('Jede Maschine hat einen Tank, der beim Fahren und noch stärker bei der Feldarbeit leer wird. Den Füllstand siehst du im Auswahlfeld und im Fuhrpark. Ist der Tank leer, fährt die Maschine von selbst zur nächsten Tankstelle in Maisach, tankt voll und setzt ihre Arbeit an der Stelle fort, wo sie aufgehört hat. Der Kraftstoff kostet Geld. Die Tankstellen sind auf der Karte eingezeichnet und im Fuhrpark aufgelistet.')),
    section('Geld',
      p(`Du startest mit etwas Kapital. Das Konto darf bis ${formatEuro(-DISPO_LIMIT)} ins Minus (Dispo). Saatgut lässt sich dann noch kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Ist das Konto zu weit überzogen, wird die Pacht gekündigt.`)),
    section('Speichern',
      p('Das Spiel speichert automatisch in deinem Browser. Beim nächsten Start kannst du auf dem Startbildschirm weiterspielen oder neu beginnen.')),
  );
}
