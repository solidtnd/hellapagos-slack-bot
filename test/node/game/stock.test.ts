import { GAME_DAYS, LAST_JOIN_DAY, WOOD_PER_SEAT } from "@/game/constants";
import {
  consume,
  currentStock,
  deriveStock,
  morningStock,
  shortage,
  startingSupply,
  stockAfterConsumption,
  stockBeforeConsumption,
  type StockRecords,
} from "@/game/stock";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { gameDay, stock, survivors } from "./arbitraries";

// 持ち込み物資の数はルールで決まった値なので、性質ではなく具体的な値で確かめる。
describe("持ち込み物資", () => {
  it.each([
    [0, 0, 0],
    [1, 2, 2],
    [3, 6, 6],
    [30, 60, 60],
  ])("n=%i なら食料 %i、水 %i", (n, food, water) => {
    expect(startingSupply(n)).toEqual({ food, water });
  });
});

const registeredCount = fc.integer({ min: 0, max: 30 });
const delta = fc.record({
  foodDelta: fc.integer({ min: 0, max: 3 }),
  waterDelta: fc.integer({ min: 0, max: 6 }),
  woodDelta: fc.integer({ min: 0, max: 8 }),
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
        expect(stock.food).toBe(supply.food + sum(as.map((a) => a.foodDelta)) - sum(cs));
        expect(stock.water).toBe(supply.water + sum(as.map((a) => a.waterDelta)) - sum(cs));
        expect(stock.wood).toBe(sum(as.map((a) => a.woodDelta)));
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

describe("不足", () => {
  it("足りない数を足すと必要な数にちょうど届き、足りていれば 0", async () => {
    await fc.assert(
      fc.property(stock, survivors, fc.constantFrom(1, 2), (st, n, perPerson) => {
        const short = shortage(st, n, perPerson);
        expect(st.food + short.food).toBe(Math.max(st.food, n * perPerson));
        expect(st.water + short.water).toBe(Math.max(st.water, n * perPerson));
      }),
    );
  });
});

describe("ある時点の在庫", () => {
  const records: fc.Arbitrary<StockRecords> = fc.record({
    players: fc.array(fc.record({ joinedDay: fc.integer({ min: 1, max: LAST_JOIN_DAY }) }), { maxLength: 8 }),
    actions: fc.array(
      fc.record({
        day: gameDay,
        foodDelta: fc.integer({ min: 0, max: 3 }),
        waterDelta: fc.integer({ min: 0, max: 3 }),
        woodDelta: fc.integer({ min: 0, max: 6 }),
      }),
      { maxLength: 30 },
    ),
    // 消費は1日に1回まで。
    consumptions: fc.uniqueArray(fc.record({ day: gameDay, survivors: fc.integer({ min: 0, max: 8 }) }), {
      selector: (c) => c.day,
    }),
  });

  /** day 日目より後の記録を除く。 */
  const through = (r: StockRecords, day: number): StockRecords => ({
    players: r.players.filter((p) => p.joinedDay <= day),
    actions: r.actions.filter((a) => a.day <= day),
    consumptions: r.consumptions.filter((c) => c.day <= day),
  });

  it("朝の在庫は、前の日の消費後の在庫と同じ", async () => {
    await fc.assert(
      fc.property(records, gameDay, (r, day) => {
        expect(morningStock(r, day)).toEqual(stockAfterConsumption(r, day - 1));
      }),
    );
  });

  it("その日のアクションは、朝の在庫に含まれず、消費前の在庫には含まれる", async () => {
    await fc.assert(
      fc.property(records, gameDay, fc.integer({ min: 1, max: 3 }), (r, day, food) => {
        const added = { ...r, actions: [...r.actions, { day, foodDelta: food, waterDelta: 0, woodDelta: 0 }] };
        expect(morningStock(added, day)).toEqual(morningStock(r, day));
        expect(stockBeforeConsumption(added, day).food).toBe(stockBeforeConsumption(r, day).food + food);
      }),
    );
  });

  it("消費後の在庫は、消費前の在庫からその日の生存者の分を消費したもの", async () => {
    await fc.assert(
      fc.property(records, gameDay, (r, day) => {
        const survivors = r.consumptions.find((c) => c.day === day)?.survivors ?? 0;
        expect(stockAfterConsumption(r, day)).toEqual(consume(stockBeforeConsumption(r, day), survivors));
      }),
    );
  });

  it("その日より後の記録は、その日の在庫に影響しない", async () => {
    await fc.assert(
      fc.property(records, gameDay, (r, day) => {
        const past = through(r, day);
        expect(stockBeforeConsumption(r, day)).toEqual(stockBeforeConsumption(past, day));
        expect(stockAfterConsumption(r, day)).toEqual(stockAfterConsumption(past, day));
        expect(stockAfterConsumption(r, day)).toEqual(currentStock(past));
      }),
    );
  });

  it("今の在庫は、最後の日の消費後の在庫", async () => {
    await fc.assert(
      fc.property(records, (r) => {
        expect(currentStock(r)).toEqual(stockAfterConsumption(r, GAME_DAYS));
      }),
    );
  });
});
