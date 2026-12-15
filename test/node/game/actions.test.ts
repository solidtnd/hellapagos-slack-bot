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
  it("釣り、水汲み、伐採を等確率で選ぶ", () => {
    expect(chooseAutoAction(sequenceRng([0]))).toBe("fish");
    expect(chooseAutoAction(sequenceRng([1]))).toBe("water");
    expect(chooseAutoAction(sequenceRng([2]))).toBe("wood");
  });
});
