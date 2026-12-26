import { chooseAutoAction, fish, gatherWood, rollAction } from "@/game/actions";
import { ACTION_KINDS, type ActionKind, type WoodExtra } from "@/game/constants";
import type { Rng } from "@/game/random";
import type { Stock } from "@/game/stock";
import type { Weather } from "@/game/weather";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stock, survivors, weather } from "./arbitraries";

/** 常に value を返し、渡された上限を記録する Rng。 */
const fixedRng = (value: number): Rng & { maxes: number[] } => {
  return {
    maxes: [],
    int(maxExclusive) {
      this.maxes.push(maxExclusive);
      return value % maxExclusive;
    },
  };
};

const ROLLS = [0, 1, 2, 3, 4, 5];
const EXTRAS: WoodExtra[] = [0, 1, 2, 3, 4, 5];

// 釣りと伐採の乱数は6通りしかないので、ランダムに選ばずすべての値を確かめる。
describe("釣り", () => {
  it("6通りの乱数のうち、食料1が3通り、2が2通り、3が1通り（確率 1/2、1/3、1/6）", () => {
    const foods = ROLLS.map((r) => fish(fixedRng(r)).food);
    expect([1, 2, 3].map((f) => foods.filter((x) => x === f).length)).toEqual([3, 2, 1]);
  });

  it("乱数は6通りから1回だけ引く", () => {
    const rng = fixedRng(0);
    fish(rng);
    expect(rng.maxes).toEqual([6]);
  });
});

describe("水汲み", () => {
  it("その日の天気の水の量を得る", async () => {
    await fc.assert(
      fc.property(weather, (w) => {
        expect(rollAction("water", 0, w, fixedRng(0))).toMatchObject({ foodDelta: 0, waterDelta: w.water, woodDelta: 0, bitten: false });
      }),
    );
  });
});

describe("伐採", () => {
  it.each(EXTRAS)("追加 %i なら、6通りの乱数のうち追加の数だけ咬まれる（確率 k/6）", (k) => {
    const results = ROLLS.map((r) => gatherWood(k, fixedRng(r)));
    expect(results.filter((r) => r.bitten)).toHaveLength(k);
  });

  it.each(EXTRAS)("追加 %i なら、咬まれると木材は確実な1だけ、咬まれなければ 1 + 追加", (k) => {
    for (const r of ROLLS) {
      const { wood, bitten } = gatherWood(k, fixedRng(r));
      expect(wood).toBe(bitten ? 1 : 1 + k);
    }
  });

  it("追加0なら乱数を使わない", () => {
    const rng = fixedRng(0);
    expect(gatherWood(0, rng)).toEqual({ wood: 1, bitten: false });
    expect(rng.maxes).toEqual([]);
  });
});

describe("代行", () => {
  /** 乱数の値を変えて、代行が選びうるアクションをすべて集める。 */
  const possibleActions = (s: Stock, n: number, w: Weather): ActionKind[] => {
    const probe = fixedRng(0);
    chooseAutoAction(s, n, w, probe);
    expect(probe.maxes).toHaveLength(1);
    const [size] = probe.maxes;
    return Array.from({ length: size! }, (_, r) => chooseAutoAction(s, n, w, fixedRng(r)));
  };

  /** 嵐でない日は消費（🐟と💧を1人1ずつ）、嵐の日は出航（席と、🐟と💧を1人2ずつ）に足りない物資を集めるアクション。 */
  const shortages = (s: Stock, n: number, w: Weather): ActionKind[] => {
    const perPerson = w.hurricane ? 2 : 1;
    const short: Record<ActionKind, boolean> = {
      fish: s.food < n * perPerson,
      water: s.water < n * perPerson,
      wood: w.hurricane && s.rafts < n,
    };
    return ACTION_KINDS.filter((k) => short[k]);
  };

  it("乱数は1回だけ引き、選びうるアクションは重複しない（等確率）", async () => {
    await fc.assert(
      fc.property(stock, survivors, weather, (s, n, w) => {
        const actions = possibleActions(s, n, w);
        expect(new Set(actions).size).toBe(actions.length);
      }),
    );
  });

  it("快晴の日は水汲みを選ばない", async () => {
    await fc.assert(
      fc.property(stock, survivors, weather, (s, n, w) => {
        fc.pre(w.water === 0);
        expect(possibleActions(s, n, w)).not.toContain("water");
      }),
    );
  });

  it("足りない物資があればそれを集めるアクションから、なければすべてのアクションから選ぶ（快晴の日の水汲みを除く）", async () => {
    await fc.assert(
      fc.property(stock, survivors, weather, (s, n, w) => {
        const available = ACTION_KINDS.filter((k) => k !== "water" || w.water > 0);
        const needed = shortages(s, n, w).filter((k) => available.includes(k));
        const expected = needed.length > 0 ? needed : available;
        expect([...possibleActions(s, n, w)].sort()).toEqual([...expected].sort());
      }),
    );
  });
});
