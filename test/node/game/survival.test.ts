import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { consume } from "../../../src/game/state";
import { canEscape, evaluateEvening, hurricaneCapacity } from "../../../src/game/survival";
import { stock, survivors } from "./arbitraries";

describe("嵐で乗れる人数", () => {
  it("席数と、水と食料を1人2ずつ用意できる人数を超えない、最大の人数", async () => {
    await fc.assert(
      fc.property(stock, (s) => {
        const k = hurricaneCapacity(s);
        const fits = (n: number) => n <= s.rafts && 2 * n <= s.water && 2 * n <= s.food;
        expect(fits(k)).toBe(true);
        expect(fits(k + 1)).toBe(false);
      }),
    );
  });
});

describe("夕方の判定（嵐でない日）", () => {
  it("水と食料がどちらも生存者数以上なら消費する", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        const enough = s.food >= n && s.water >= n;
        expect(evaluateEvening(s, n, false).type === "consume").toBe(enough);
      }),
    );
  });

  it("足りなければ、残る人数がちょうど水と食料で足りるように投票で脱落させる", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        const outcome = evaluateEvening(s, n, false);
        fc.pre(outcome.type === "vote");
        expect(outcome).toEqual({ type: "vote", kind: "shortage", eliminate: n - Math.min(s.food, s.water) });
        expect(outcome.eliminate).toBeGreaterThanOrEqual(1);
        expect(outcome.eliminate).toBeLessThan(n);
      }),
    );
  });

  it("水か食料が0なら全滅する", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        expect(evaluateEvening(s, n, false).type === "all_dead").toBe(Math.min(s.food, s.water) === 0);
      }),
    );
  });

  it("嵐の日の結果（脱出、嵐で全員敗北）は返さない", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        expect(["consume", "vote", "all_dead"]).toContain(evaluateEvening(s, n, false).type);
      }),
    );
  });
});

describe("夕方の判定（嵐の日）", () => {
  it("乗れる人数が0なら、在庫によらず全員敗北（全滅にはならない）", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        expect(evaluateEvening(s, n, true).type === "hurricane_lost").toBe(hurricaneCapacity(s) === 0);
      }),
    );
  });

  it("全員が乗れるなら脱出、乗れない人がいれば、その人数を投票で脱落させる", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        const k = hurricaneCapacity(s);
        fc.pre(k > 0);
        expect(evaluateEvening(s, n, true)).toEqual(
          n <= k ? { type: "escape", survivors: n } : { type: "vote", kind: "hurricane", eliminate: n - k },
        );
      }),
    );
  });

  it("嵐の日に脱出するなら、消費した後も脱出の条件を満たす", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        fc.pre(evaluateEvening(s, n, true).type === "escape");
        expect(canEscape(consume(s, n), n)).toBe(true);
      }),
    );
  });
});

describe("脱出の判定", () => {
  it("消費後に席数、水、食料がどれも生存者数以上なら成立する", async () => {
    await fc.assert(
      fc.property(stock, survivors, (s, n) => {
        expect(canEscape(s, n)).toBe(s.rafts >= n && s.water >= n && s.food >= n);
      }),
    );
  });

  it("生存者が0人なら成立しない", async () => {
    await fc.assert(
      fc.property(stock, (s) => {
        expect(canEscape(s, 0)).toBe(false);
      }),
    );
  });
});
