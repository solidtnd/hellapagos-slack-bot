import * as fc from "fast-check";
import { WOOD_PER_SEAT } from "../../../src/game/constants";
import type { Rng } from "../../../src/game/random";
import type { Stock } from "../../../src/game/state";

/** 乱数の元にする値の列。 */
export const seeds = fc.array(fc.nat(), { minLength: 1, maxLength: 20 });

/** seeds を順に繰り返し使う Rng。呼ばれた回数を数える。 */
export function seededRng(values: readonly number[]): Rng & { calls: number } {
  return {
    calls: 0,
    int(maxExclusive) {
      return values[this.calls++ % values.length]! % maxExclusive;
    },
  };
}

export function stockOf(food: number, water: number, wood: number): Stock {
  return { food, water, wood, rafts: Math.floor(wood / WOOD_PER_SEAT), woodProgress: wood % WOOD_PER_SEAT };
}

/** 夕方にありうる在庫。境目の値がよく出るように、生存者数と同じくらいの範囲にする。 */
export const stock = fc
  .record({
    food: fc.integer({ min: 0, max: 30 }),
    water: fc.integer({ min: 0, max: 30 }),
    wood: fc.integer({ min: 0, max: 12 * WOOD_PER_SEAT }),
  })
  .map(({ food, water, wood }) => stockOf(food, water, wood));

export const survivors = fc.integer({ min: 1, max: 12 });

export const weather = fc.record({
  water: fc.constantFrom(0, 1, 2, 3) as fc.Arbitrary<0 | 1 | 2 | 3>,
  hurricane: fc.boolean(),
});
