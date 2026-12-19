import { describe, expect, it } from "vitest";
import { chooseAutoAction, collectWater, fish, gatherWood } from "../../../src/game/actions";
import { sequenceRng } from "../../../src/game/random";

describe("釣り", () => {
  it.each([
    [0, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
  ])("乱数 %i なら食料 %i（確率 1/2、1/3、1/6）", (roll, food) => {
    expect(fish(sequenceRng([roll]))).toEqual({ food });
  });
});

describe("水汲み", () => {
  it("その日の天気の水の量を得る", () => {
    expect(collectWater({ water: 0, hurricane: false })).toEqual({ water: 0 });
    expect(collectWater({ water: 3, hurricane: false })).toEqual({ water: 3 });
    expect(collectWater({ water: 2, hurricane: true })).toEqual({ water: 2 });
  });
});

describe("伐採", () => {
  it("k=0 は常に木材1で咬まれず、乱数を使わない", () => {
    expect(gatherWood(0, sequenceRng([]))).toEqual({ wood: 1, bitten: false });
  });

  it("k=3 で乱数が3未満なら咬まれ、木材は確実な1だけ", () => {
    expect(gatherWood(3, sequenceRng([2]))).toEqual({ wood: 1, bitten: true });
  });

  it("k=3 で乱数が3以上なら成功し、木材は 1 + 3", () => {
    expect(gatherWood(3, sequenceRng([3]))).toEqual({ wood: 4, bitten: false });
  });

  it("k=5 は乱数が5のときだけ成功する", () => {
    expect(gatherWood(5, sequenceRng([4]))).toEqual({ wood: 1, bitten: true });
    expect(gatherWood(5, sequenceRng([5]))).toEqual({ wood: 6, bitten: false });
  });
});

describe("代行", () => {
  const stock = (food: number, water: number, rafts = 0) => ({ food, water, wood: rafts * 6, rafts, woodProgress: 0 });
  const rain = { water: 2, hurricane: false } as const;
  const sunny = { water: 0, hurricane: false } as const;
  const storm = { water: 2, hurricane: true } as const;
  /** 乱数 0, 1, 2 で選ばれる行動。候補が少ないときは、候補の数で割った余りを使う。 */
  const picks = (s: ReturnType<typeof stock>, survivors: number, weather: { water: 0 | 1 | 2 | 3; hurricane: boolean }) =>
    [0, 1, 2].map((r) => chooseAutoAction(s, survivors, weather, { int: (max) => r % max }));

  it("足りていれば、釣り、水汲み、伐採を等確率で選ぶ", () => {
    expect(picks(stock(5, 5), 5, rain)).toEqual(["fish", "water", "wood"]);
  });

  it("快晴の日は、水汲みを選ばない", () => {
    expect(picks(stock(5, 5), 5, sunny)).toEqual(["fish", "wood", "fish"]);
  });

  it("食料が足りなければ釣り、水が足りなければ水汲みを選ぶ", () => {
    expect(picks(stock(4, 5), 5, rain)).toEqual(["fish", "fish", "fish"]);
    expect(picks(stock(5, 4), 5, rain)).toEqual(["water", "water", "water"]);
  });

  it("両方足りなければ、少ないほうを優先せず等確率で選ぶ", () => {
    expect(picks(stock(0, 4), 5, rain)).toEqual(["fish", "water", "fish"]);
  });

  it("快晴の日に水だけが足りなければ、水汲みの代わりに釣りと伐採から選ぶ", () => {
    expect(picks(stock(5, 4), 5, sunny)).toEqual(["fish", "wood", "fish"]);
  });

  it("嵐の日は、出航に足りない席と、🍖×2・💧×2 を見る", () => {
    // 消費には足りているが、出航には席も食料も足りない
    expect(picks(stock(9, 10, 5), 5, storm)).toEqual(["fish", "fish", "fish"]);
    expect(picks(stock(10, 10, 4), 5, storm)).toEqual(["wood", "wood", "wood"]);
    expect(picks(stock(10, 10, 5), 5, storm)).toEqual(["fish", "water", "wood"]);
  });
});
