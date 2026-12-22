import { describe, expect, it } from 'vitest';
import { BETRIEB_PRICE, CROPS, GOODS, MACHINES, SELL_FACTOR, START_MONEY } from '../config/balance';
import { createNewGame } from './newGame';
import { scoreOf } from './score';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

describe('Vermögen', () => {
  it('zählt Geld, Maschinen und Saatgut eines neuen Spiels', () => {
    const map = makeTestMap();
    const store = new GameStore(createNewGame(map), map);
    const machines = store.state.machines.reduce((a, m) => a + MACHINES[m.type].price * SELL_FACTOR, 0);
    const expected = START_MONEY + machines + 5 * CROPS.gerste.seedPricePerHa;
    expect(scoreOf(store).vermoegen).toBe(Math.round(expected));
  });

  it('steigt mit dem Lagerbestand um dessen Marktwert', () => {
    const map = makeTestMap();
    const store = new GameStore(createNewGame(map), map);
    const before = scoreOf(store).vermoegen;
    store.state.storage.weizen = 10;
    expect(scoreOf(store).vermoegen).toBe(Math.round(before + 10 * GOODS.weizen.pricePerT));
  });

  it('ein eigener Betrieb zählt mit halbem Kaufpreis und dem Wert seines Lagers', () => {
    const map = makeTestMap();
    const store = new GameStore(createNewGame(map), map);
    const before = scoreOf(store).vermoegen;
    store.state.betriebe['back1'] = { stock: { brot: 4 }, open: true };
    expect(scoreOf(store).vermoegen).toBe(Math.round(before + BETRIEB_PRICE.baeckerei * SELL_FACTOR + 4 * GOODS.brot.pricePerT));
    expect(scoreOf(store).betriebe).toBe(1);
  });
});
