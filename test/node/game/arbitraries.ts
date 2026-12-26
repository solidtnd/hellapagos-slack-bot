import { GAME_DAYS, LAST_JOIN_DAY, WOOD_PER_SEAT } from "@/game/constants";
import type { PlayerFacts } from "@/game/players";
import type { Rng } from "@/game/random";
import type { Stock } from "@/game/stock";
import * as fc from "fast-check";

/** 乱数の元にする値の列。 */
export const seeds = fc.array(fc.nat(), { minLength: 1, maxLength: 20 });

/** seeds を順に繰り返し使う Rng。呼ばれた回数を数える。 */
export const seededRng = (values: readonly number[]): Rng & { calls: number } => {
  return {
    calls: 0,
    int(maxExclusive) {
      return values[this.calls++ % values.length]! % maxExclusive;
    },
  };
};

export const stockOf = (food: number, water: number, wood: number): Stock => {
  return { food, water, wood, rafts: Math.floor(wood / WOOD_PER_SEAT), woodProgress: wood % WOOD_PER_SEAT };
};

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
  water: fc.constantFrom<0 | 1 | 2 | 3>(0, 1, 2, 3),
  hurricane: fc.boolean(),
});

/** players が使う参加者の ID。 */
export const IDS = ["A", "B", "C", "D", "E", "F"];
export const gameDay = fc.integer({ min: 1, max: GAME_DAYS });

const player = (userId: string) =>
  fc
    .record({
      joinedDay: fc.integer({ min: 1, max: LAST_JOIN_DAY }),
      status: fc.constantFrom("alive", "eliminated", "escaped"),
      eliminatedAfter: fc.integer({ min: 0, max: GAME_DAYS }),
      bittenDays: fc.uniqueArray(gameDay, { maxLength: 4 }),
    })
    .map(({ joinedDay, status, eliminatedAfter, bittenDays }): PlayerFacts => ({
      userId,
      joinedDay,
      status,
      // 脱落した人は、参加した日以降に脱落している。
      eliminatedDay: status === "eliminated" ? Math.min(joinedDay + eliminatedAfter, GAME_DAYS) : null,
      bittenDays,
    }));

/** 参加者の一覧。脱落、脱出、咬まれた日のさまざまな組み合わせになる。 */
export const players = fc
  .subarray(IDS)
  .chain((ids) => fc.tuple(...ids.map(player)))
  .map((ps): PlayerFacts[] => ps);
