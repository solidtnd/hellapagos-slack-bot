import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { GAME_DAYS, LAST_JOIN_DAY } from "../../../src/game/constants";
import {
  currentStock,
  eligibleVoters,
  isSickOn,
  morningStock,
  stockAfterConsumption,
  stockBeforeConsumption,
  survivorsOnDay,
  validVotes,
  type PlayerFacts,
  type StockRecords,
} from "../../../src/game/records";
import { consume } from "../../../src/game/state";

const IDS = ["A", "B", "C", "D", "E", "F"];
const gameDay = fc.integer({ min: 1, max: GAME_DAYS });

const player = (userId: string) =>
  fc
    .record({
      joinedDay: fc.integer({ min: 1, max: LAST_JOIN_DAY }),
      status: fc.constantFrom("alive", "eliminated", "escaped") as fc.Arbitrary<PlayerFacts["status"]>,
      eliminatedAfter: fc.integer({ min: 0, max: GAME_DAYS }),
      bittenDays: fc.uniqueArray(gameDay, { maxLength: 4 }),
    })
    .map(
      ({ joinedDay, status, eliminatedAfter, bittenDays }): PlayerFacts => ({
        userId,
        joinedDay,
        status,
        // 脱落した人は、参加した日以降に脱落している。
        eliminatedDay: status === "eliminated" ? Math.min(joinedDay + eliminatedAfter, GAME_DAYS) : null,
        bittenDays,
      }),
    );

const players = fc
  .subarray(IDS)
  .chain((ids) => fc.tuple(...ids.map(player)))
  .map((ps): PlayerFacts[] => ps);

/** 前の日までに脱落していない、参加済みの住人か。 */
const isSurvivorOn = (p: PlayerFacts, day: number) =>
  p.joinedDay <= day && !(p.status === "eliminated" && p.eliminatedDay! < day);

describe("その日の生存者", () => {
  it("参加済みで前の日までに脱落していない人を、元の順番のまま選ぶ", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        expect(survivorsOnDay(ps, day)).toEqual(ps.filter((p) => isSurvivorOn(p, day)));
      }),
    );
  });

  it("その日に脱落した人と脱出した人も、その日の生存者に含める", async () => {
    await fc.assert(
      fc.property(players, (ps) => {
        for (const p of ps.filter((p) => p.status === "eliminated")) {
          expect(survivorsOnDay(ps, p.eliminatedDay!)).toContain(p);
        }
        for (const p of ps.filter((p) => p.status === "escaped")) {
          expect(survivorsOnDay(ps, GAME_DAYS)).toContain(p);
        }
      }),
    );
  });
});

describe("病気", () => {
  it("前の日に咬まれた人だけが、その日は行動できない", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        for (const p of ps) expect(isSickOn(p, day)).toBe(p.bittenDays.includes(day - 1));
      }),
    );
  });

  it("後の日に咬まれても、それより前の日の病気と投票できる人は変わらない", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        const later = ps.map((p) => ({ ...p, bittenDays: [...p.bittenDays, day + 1] }));
        expect(later.map((p) => isSickOn(p, day))).toEqual(ps.map((p) => isSickOn(p, day)));
        expect(eligibleVoters(later, day).map((p) => p.userId)).toEqual(eligibleVoters(ps, day).map((p) => p.userId));
      }),
    );
  });
});

describe("投票できる人", () => {
  it("その日の生存者のうち、その日に咬まれていない人", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        expect(eligibleVoters(ps, day)).toEqual(survivorsOnDay(ps, day).filter((p) => !p.bittenDays.includes(day)));
      }),
    );
  });
});

describe("数える票", () => {
  const ballots = fc.array(fc.record({ voterId: fc.constantFrom(...IDS), targetId: fc.constantFrom(...IDS) }), {
    maxLength: 12,
  });

  it("投票できる人から、その日の生存者のうち自分以外への票だけを、元の順番のまま数える", async () => {
    await fc.assert(
      fc.property(players, gameDay, ballots, (ps, day, bs) => {
        const voters = eligibleVoters(ps, day).map((p) => p.userId);
        const targets = survivorsOnDay(ps, day).map((p) => p.userId);
        const expected = bs
          .filter((b) => voters.includes(b.voterId) && targets.includes(b.targetId) && b.voterId !== b.targetId)
          .map((b) => ({ voter: b.voterId, target: b.targetId }));
        expect(validVotes(ps, day, bs)).toEqual(expected);
      }),
    );
  });
});

describe("ある時点の在庫", () => {
  const records: fc.Arbitrary<StockRecords> = fc.record({
    players: fc.array(fc.record({ joinedDay: fc.integer({ min: 1, max: LAST_JOIN_DAY }) }), { maxLength: 8 }),
    actions: fc.array(
      fc.record({
        day: gameDay,
        foodDelta: fc.integer({ min: 0, max: 3 }),
        waterDelta: fc.integer({ min: 0, max: 3 }),
        woodDelta: fc.integer({ min: 0, max: 6 }),
      }),
      { maxLength: 30 },
    ),
    // 消費は1日に1回まで。
    consumptions: fc.uniqueArray(fc.record({ day: gameDay, survivors: fc.integer({ min: 0, max: 8 }) }), {
      selector: (c) => c.day,
    }),
  });

  /** day 日目より後の記録を除く。 */
  const through = (r: StockRecords, day: number): StockRecords => ({
    players: r.players.filter((p) => p.joinedDay <= day),
    actions: r.actions.filter((a) => a.day <= day),
    consumptions: r.consumptions.filter((c) => c.day <= day),
  });

  it("朝の在庫は、前の日の消費後の在庫と同じ", async () => {
    await fc.assert(
      fc.property(records, gameDay, (r, day) => {
        expect(morningStock(r, day)).toEqual(stockAfterConsumption(r, day - 1));
      }),
    );
  });

  it("その日のアクションは、朝の在庫に含まれず、消費前の在庫には含まれる", async () => {
    await fc.assert(
      fc.property(records, gameDay, fc.integer({ min: 1, max: 3 }), (r, day, food) => {
        const added = { ...r, actions: [...r.actions, { day, foodDelta: food, waterDelta: 0, woodDelta: 0 }] };
        expect(morningStock(added, day)).toEqual(morningStock(r, day));
        expect(stockBeforeConsumption(added, day).food).toBe(stockBeforeConsumption(r, day).food + food);
      }),
    );
  });

  it("消費後の在庫は、消費前の在庫からその日の生存者の分を消費したもの", async () => {
    await fc.assert(
      fc.property(records, gameDay, (r, day) => {
        const survivors = r.consumptions.find((c) => c.day === day)?.survivors ?? 0;
        expect(stockAfterConsumption(r, day)).toEqual(consume(stockBeforeConsumption(r, day), survivors));
      }),
    );
  });

  it("その日より後の記録は、その日の在庫に影響しない", async () => {
    await fc.assert(
      fc.property(records, gameDay, (r, day) => {
        const past = through(r, day);
        expect(stockBeforeConsumption(r, day)).toEqual(stockBeforeConsumption(past, day));
        expect(stockAfterConsumption(r, day)).toEqual(stockAfterConsumption(past, day));
        expect(stockAfterConsumption(r, day)).toEqual(currentStock(past));
      }),
    );
  });

  it("今の在庫は、最後の日の消費後の在庫", async () => {
    await fc.assert(
      fc.property(records, (r) => {
        expect(currentStock(r)).toEqual(stockAfterConsumption(r, GAME_DAYS));
      }),
    );
  });
});
