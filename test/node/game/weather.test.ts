import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FIRST_HURRICANE_DAY, GAME_DAYS } from "../../../src/game/constants";
import { cryptoRng } from "../../../src/game/random";
import { createWeatherSequence, type Weather } from "../../../src/game/weather";
import { seededRng, seeds } from "./arbitraries";

function checkSequence(days: Weather[]) {
  expect(days).toHaveLength(GAME_DAYS);
  const hurricanes = days.flatMap((d, i) => (d.hurricane ? [i + 1] : []));
  expect(hurricanes).toHaveLength(1);
  expect(hurricanes[0]).toBeGreaterThanOrEqual(FIRST_HURRICANE_DAY);
  expect(days.find((d) => d.hurricane)?.water).toBe(2);
  const calm = days.filter((d) => !d.hurricane).map((d) => d.water);
  const count = (w: number) => calm.filter((x) => x === w).length;
  expect([count(0), count(1), count(2), count(3)]).toEqual([3, 3, 3, 2]);
}

describe("天気の並び", () => {
  it("12日分で、水 0/1/2/3 が 3/3/3/2 日、嵐が7〜12日目に1日ある", async () => {
    await fc.assert(
      fc.property(seeds, (values) => {
        checkSequence(createWeatherSequence(seededRng(values)));
      }),
    );
  });

  it("本番の乱数でも同じ決まりを満たす", () => {
    checkSequence(createWeatherSequence(cryptoRng));
  });

  it("嵐は7日目から12日目のどの日にも来うる", async () => {
    // 決まった seed で多くの乱数の列を作り、嵐の来た日を集める。
    const samples = await fc.sample(seeds, { numRuns: 300, seed: 0 });
    const positions = new Set(
      samples.map((values) => createWeatherSequence(seededRng(values)).findIndex((d) => d.hurricane) + 1),
    );
    expect(positions).toEqual(new Set([7, 8, 9, 10, 11, 12]));
  });
});
