import { describe, expect, it } from "vitest";
import { consume, type Stock } from "../../../src/game/state";
import { canEscape, evaluateEvening, hurricaneCapacity } from "../../../src/game/survival";

function stock(food: number, water: number, wood = 0): Stock {
  return { food, water, wood, rafts: Math.floor(wood / 6), woodProgress: wood % 6 };
}

describe("夕方の判定（嵐でない日）", () => {
  it("水と食料がどちらも S 以上なら消費する", () => {
    expect(evaluateEvening(stock(5, 5), 5, false)).toEqual({ type: "consume", survivors: 5 });
  });

  it("min(水, 食料) = S − 2 なら投票で2人", () => {
    expect(evaluateEvening(stock(3, 10), 5, false)).toEqual({ type: "vote", kind: "shortage", eliminate: 2 });
    expect(evaluateEvening(stock(10, 3), 5, false)).toEqual({ type: "vote", kind: "shortage", eliminate: 2 });
  });

  it("min(水, 食料) = 0 なら全滅", () => {
    expect(evaluateEvening(stock(0, 10), 5, false)).toEqual({ type: "all_dead" });
  });
});

describe("夕方の判定（嵐の日）", () => {
  it("S ≤ K なら脱出", () => {
    // 木材12で2席、食料と水が4ずつなので K = 2
    expect(evaluateEvening(stock(4, 4, 12), 2, true)).toEqual({ type: "escape", survivors: 2 });
  });

  it("S = K + 1 なら投票で1人", () => {
    expect(evaluateEvening(stock(4, 4, 12), 3, true)).toEqual({ type: "vote", kind: "hurricane", eliminate: 1 });
  });

  it("K = 0 なら、在庫が0でも嵐で全員敗北（全滅にはならない）", () => {
    expect(evaluateEvening(stock(0, 0, 0), 3, true)).toEqual({ type: "hurricane_lost" });
    expect(evaluateEvening(stock(10, 10, 0), 3, true)).toEqual({ type: "hurricane_lost" });
  });

  it("嵐の日は「消費して続く」を返さない", () => {
    expect(evaluateEvening(stock(100, 100, 600), 3, true).type).toBe("escape");
  });
});

describe("嵐で乗れる人数", () => {
  it("水と食料は半分にして切り捨てる", () => {
    expect(hurricaneCapacity(stock(5, 3, 60))).toBe(1);
    expect(hurricaneCapacity(stock(1, 100, 60))).toBe(0);
    expect(hurricaneCapacity(stock(100, 100, 18))).toBe(3);
  });
});

describe("脱出の判定", () => {
  it("消費後に席数、水、食料がどれも S 以上なら成立", () => {
    expect(canEscape(consume(stock(4, 4, 12), 2), 2)).toBe(true);
  });

  it("席数が S − 1 なら不成立", () => {
    expect(canEscape(consume(stock(10, 10, 6), 2), 2)).toBe(false);
  });

  it("消費後の水が S 未満なら不成立", () => {
    expect(canEscape(consume(stock(10, 3, 12), 2), 2)).toBe(false);
  });

  it("1日目に1人、木材6、水と食料が2 なら成立", () => {
    expect(canEscape(consume(stock(2, 2, 6), 1), 1)).toBe(true);
  });
});
