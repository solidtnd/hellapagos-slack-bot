import { describe, expect, it } from "vitest";
import { cryptoRng, sequenceRng, type Rng } from "../../../src/game/random";
import { createWeatherSequence } from "../../../src/game/weather";

/** 何通りもの並びで性質を確かめるための、決まった疑似乱数の Rng。 */
function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return {
    int(max: number) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s % max;
    },
  };
}

function checkSequence(days: ReturnType<typeof createWeatherSequence>) {
  expect(days).toHaveLength(12);
  const hurricanes = days.map((d, i) => (d.hurricane ? i + 1 : 0)).filter((d) => d > 0);
  expect(hurricanes).toHaveLength(1);
  expect(hurricanes[0]).toBeGreaterThanOrEqual(7);
  expect(hurricanes[0]).toBeLessThanOrEqual(12);
  expect(days.find((d) => d.hurricane)?.water).toBe(2);
  const calm = days.filter((d) => !d.hurricane).map((d) => d.water);
  const count = (w: number) => calm.filter((x) => x === w).length;
  expect([count(0), count(1), count(2), count(3)]).toEqual([3, 3, 3, 2]);
}

describe("天気の並び", () => {
  it("12日分で、水 0/1/2/3 が 3/3/3/2 日、嵐が7〜12日目に1日ある", () => {
    for (let seed = 0; seed < 300; seed++) {
      checkSequence(createWeatherSequence(seededRng(seed)));
    }
    checkSequence(createWeatherSequence(cryptoRng));
  });

  it("嵐は7日目にも12日目にも来うる", () => {
    const positions = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      positions.add(createWeatherSequence(seededRng(seed)).findIndex((d) => d.hurricane) + 1);
    }
    expect(positions).toEqual(new Set([7, 8, 9, 10, 11, 12]));
  });

  it("乱数がすべて0でも正しい並びになる", () => {
    checkSequence(createWeatherSequence(sequenceRng(Array(100).fill(0))));
  });
});
