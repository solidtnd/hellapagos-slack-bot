import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { WOOD_PER_SEAT } from "../../../src/game/constants";
import { consume, deriveStock, startingSupply } from "../../../src/game/state";

// 持ち込み物資の数はルールで決まった値なので、性質ではなく具体的な値で確かめる。
describe("持ち込み物資", () => {
  it.each([
    [0, 0, 0],
    [1, 2, 2],
    [3, 5, 6],
    [10, 17, 20],
    [20, 33, 40],
    [30, 50, 60],
  ])("n=%i なら食料 %i、水 %i", (n, food, water) => {
    expect(startingSupply(n)).toEqual({ food, water });
  });
});

const registeredCount = fc.integer({ min: 0, max: 30 });
const delta = fc.record({
  food: fc.integer({ min: 0, max: 3 }),
  water: fc.integer({ min: 0, max: 6 }),
  wood: fc.integer({ min: 0, max: 8 }),
});
const actions = fc.array(delta, { maxLength: 40 });
const consumptions = fc.array(fc.integer({ min: 0, max: 30 }), { maxLength: 12 });

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe("在庫の導出", () => {
  it("持ち込み物資にアクションの増減を足し、消費を引いた値になる", async () => {
    await fc.assert(
      fc.property(registeredCount, actions, consumptions, (n, as, cs) => {
        const stock = deriveStock(n, as, cs);
        const supply = startingSupply(n);
        expect(stock.food).toBe(supply.food + sum(as.map((a) => a.food)) - sum(cs));
        expect(stock.water).toBe(supply.water + sum(as.map((a) => a.water)) - sum(cs));
        expect(stock.wood).toBe(sum(as.map((a) => a.wood)));
      }),
    );
  });

  it("木材は席の数と端数に分かれ、端数は1席分に満たない", async () => {
    await fc.assert(
      fc.property(registeredCount, actions, consumptions, (n, as, cs) => {
        const { wood, rafts, woodProgress } = deriveStock(n, as, cs);
        expect(rafts * WOOD_PER_SEAT + woodProgress).toBe(wood);
        expect(woodProgress).toBeGreaterThanOrEqual(0);
        expect(woodProgress).toBeLessThan(WOOD_PER_SEAT);
      }),
    );
  });

  it("アクションの順番を入れ替えても在庫は変わらない", async () => {
    await fc.assert(
      fc.property(
        registeredCount,
        actions.chain((as) => fc.tuple(fc.constant(as), fc.shuffledSubarray(as, { minLength: as.length }))),
        consumptions,
        (n, [as, shuffled], cs) => {
          expect(deriveStock(n, shuffled, cs)).toEqual(deriveStock(n, as, cs));
        },
      ),
    );
  });
});

describe("消費", () => {
  it("1日分の消費を記録に足して導出した在庫と、導出した在庫から消費した在庫は同じ", async () => {
    await fc.assert(
      fc.property(registeredCount, actions, consumptions, fc.integer({ min: 0, max: 30 }), (n, as, cs, survivors) => {
        expect(consume(deriveStock(n, as, cs), survivors)).toEqual(deriveStock(n, as, [...cs, survivors]));
      }),
    );
  });
});
