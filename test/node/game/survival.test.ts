import { consume } from "@/game/stock";
import { canEscape, evaluateEvening, hurricaneCapacity } from "@/game/survival";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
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
        const fed = Math.min(s.food, s.water);
        fc.pre(0 < fed && fed < n);
        expect(evaluateEvening(s, n, false)).toEqual({ type: "vote", kind: "shortage", eliminate: n - fed });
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
});
