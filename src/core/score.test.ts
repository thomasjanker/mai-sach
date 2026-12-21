import { describe, expect, it } from 'vitest';
import { CROPS, GOODS, MACHINES, SELL_FACTOR, START_MONEY } from '../config/balance';
import { plantPrice } from './energy';
import { createNewGame } from './newGame';
import { scoreOf } from './score';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

describe('Vermögen', () => {
  it('zählt Geld, Maschinen, Startkraftwerk und Saatgut eines neuen Spiels', () => {
    const map = makeTestMap();
    const store = new GameStore(createNewGame(map), map);
    const plantId = Object.keys(store.state.energie.plants)[0]!;
    const plant = store.kraftwerkById(plantId)!;
    const machines = store.state.machines.reduce((a, m) => a + MACHINES[m.type].price * SELL_FACTOR, 0);
    const expected = START_MONEY + machines + plantPrice(plant) * SELL_FACTOR + 5 * CROPS.gerste.seedPricePerHa;
    expect(scoreOf(store).vermoegen).toBe(Math.round(expected));
  });

  it('steigt mit dem Lagerbestand um dessen Marktwert', () => {
    const map = makeTestMap();
    const store = new GameStore(createNewGame(map), map);
    const before = scoreOf(store).vermoegen;
    store.state.storage.weizen = 10;
    expect(scoreOf(store).vermoegen).toBe(Math.round(before + 10 * GOODS.weizen.pricePerT));
  });
});
