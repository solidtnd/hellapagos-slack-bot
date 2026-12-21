import * as fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { isAlreadyDoneError } from "../../src/db/repository";
import type { WoodExtra } from "../../src/game/constants";
import { deriveStock } from "../../src/game/state";
import { newAction, newRepo, resetDb, seedGame, weatherOf } from "./helpers/db";

beforeEach(resetDb);

describe("ゲーム", () => {
  it("2つ目のアクティブなゲームは作れず、終了済みのゲームは複数作れる", async () => {
    const repo = newRepo();
    const first = await seedGame(repo, "2026-12-14");
    const error = await repo.batch(repo.createGame(weatherOf(), "2026-12-15")).catch((e: unknown) => e);
    expect(isAlreadyDoneError(error)).toBe(true);

    await repo.batch([repo.finishGame(first, "all_dead", "2026-12-14")]);
    const second = await seedGame(repo, "2026-12-15");
    await repo.batch([repo.finishGame(second, "escaped", "2026-12-15")]);
    await seedGame(repo, "2026-12-16");
    expect(await repo.getActiveGame()).not.toBeNull();
    expect(await repo.hasGameEndedOn("2026-12-15")).toBe(true);
    expect(await repo.hasGameEndedOn("2026-12-16")).toBe(false);
  });

  it("同じ days.date の日は2つ作れない", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo, "2026-12-14");
    const error = await repo.batch(repo.advanceDay(gameId, 2, "2026-12-14")).catch((e: unknown) => e);
    expect(isAlreadyDoneError(error)).toBe(true);
    // batch 全体が取り消され、current_day も進んでいない
    expect((await repo.getActiveGame())?.currentDay).toBe(1);
  });

  it("job_runs の同じ組を2回入れると、2回目の batch は丸ごと取り消される", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    const at = "2026-12-14T08:00:00.000Z";
    await repo.batch([repo.insertJobRun(gameId, 1, "evening", at), repo.recordConsumption(gameId, 1, 3)]);
    const error = await repo
      .batch([repo.insertJobRun(gameId, 1, "evening", at), repo.setPhase(gameId, 1, "closed")])
      .catch((e: unknown) => e);
    expect(isAlreadyDoneError(error)).toBe(true);
    expect((await repo.getDay(gameId, 1))?.phase).toBe("action");
  });

  it("「済んでいる」とみなす制約違反は、job_runs、アクティブなゲーム、days.date だけ", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    await repo.batch([repo.recordConsumption(gameId, 1, 3)]);
    const error = await repo.batch([repo.recordConsumption(gameId, 1, 3)]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(isAlreadyDoneError(error)).toBe(false);
  });
});

describe("アクションの batch", () => {
  it("初めての参加では、住人の登録とアクションが入る", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    const result = await repo.recordAction(gameId, 1, newAction("U1"), { displayName: "Aさん" });
    expect(result).toEqual({ status: "ok", joined: true });
    expect((await repo.getPlayer(gameId, "U1"))?.displayName).toBe("Aさん");
  });

  it("同じ人の同じ日のアクションを2回入れると、2回目の batch は失敗し、住人の登録も残らない", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    await repo.recordAction(gameId, 1, newAction("U1"), null);
    // 住人の登録がないままアクションだけがある状態で、登録付きの2回目を送る
    const result = await repo.recordAction(gameId, 1, newAction("U1"), { displayName: "Aさん" });
    expect(result).toEqual({ status: "already_acted" });
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
  });

  it("phase が closing のとき、エラーにならず、どの文も0件になる", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    expect(await repo.changePhase(gameId, 1, "action", "closing")).toBe(true);
    const result = await repo.recordAction(gameId, 1, newAction("U1", { kind: "wood", bitten: true, woodDelta: 1, foodDelta: 0 }), {
      displayName: "Aさん",
    });
    expect(result).toEqual({ status: "closed" });
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
    const records = await repo.loadRecords(gameId);
    expect(records?.actions).toHaveLength(0);
  });

  it("咬まれた日は上書きされず、咬まれたアクションの日がすべて残る", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    const bite = newAction("U1", { kind: "wood", woodExtra: 3, bitten: true, foodDelta: 0, woodDelta: 1 });
    await repo.recordAction(gameId, 1, bite, { displayName: "Aさん" });
    await repo.batch([repo.insertAction(gameId, 3, bite)]);
    expect((await repo.getPlayer(gameId, "U1"))?.bittenDays).toEqual([1, 3]);
    expect((await repo.getPlayers(gameId))[0]?.bittenDays).toEqual([1, 3]);
    expect((await repo.loadRecords(gameId))?.players[0]?.bittenDays).toEqual([1, 3]);
  });

  it("2人が別々の batch で同時に参加しても、登録人数は2、持ち込み物資は n=2 の分", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    const results = await Promise.all([
      repo.recordAction(gameId, 1, newAction("U1", { foodDelta: 0 }), { displayName: "Aさん" }),
      repo.recordAction(gameId, 1, newAction("U2", { foodDelta: 0 }), { displayName: "Bさん" }),
    ]);
    expect(results).toEqual([
      { status: "ok", joined: true },
      { status: "ok", joined: true },
    ]);
    const records = await repo.loadRecords(gameId);
    expect(records?.players).toHaveLength(2);
    const stock = deriveStock(
      records!.players.length,
      records!.actions.map((a) => ({ food: a.foodDelta, water: a.waterDelta, wood: a.woodDelta })),
      [],
    );
    expect({ food: stock.food, water: stock.water }).toEqual({ food: 4, water: 4 });
  });
});

describe("記録の読み戻し", () => {
  const USERS = ["U1", "U2", "U3", "U4", "U5", "U6"];
  const action = fc.oneof(
    fc.record({ kind: fc.constant("fish" as const), foodDelta: fc.integer({ min: 1, max: 3 }) }).map((a) => ({
      ...a,
      woodExtra: null,
      bitten: false,
      waterDelta: 0,
      woodDelta: 0,
    })),
    fc.record({ kind: fc.constant("water" as const), waterDelta: fc.integer({ min: 0, max: 3 }) }).map((a) => ({
      ...a,
      woodExtra: null,
      bitten: false,
      foodDelta: 0,
      woodDelta: 0,
    })),
    fc
      .record({
        kind: fc.constant("wood" as const),
        woodExtra: fc.constantFrom(0, 1, 2, 3, 4, 5) as fc.Arbitrary<WoodExtra>,
        bitten: fc.boolean(),
      })
      .map((a) => ({ ...a, foodDelta: 0, waterDelta: 0, woodDelta: a.bitten ? 1 : 1 + a.woodExtra })),
  );
  const actions = fc
    .subarray(USERS)
    .chain((users) => fc.tuple(...users.map((u) => action.map((a) => ({ ...a, userId: u, isAuto: false })))));

  it("書き込んだ住人、アクション、消費を、そのまま読み戻せる", async () => {
    await fc.assert(
      fc.asyncProperty(actions, fc.integer({ min: 0, max: USERS.length }), async (written, survivors) => {
        await resetDb();
        const repo = newRepo();
        const gameId = await seedGame(repo);
        for (const a of written) {
          await repo.recordAction(gameId, 1, newAction(a.userId, a), { displayName: a.userId });
        }
        await repo.batch([repo.recordConsumption(gameId, 1, survivors)]);

        const records = (await repo.loadRecords(gameId))!;
        expect(records.actions).toEqual(written.map((a) => ({ ...a, gameId, day: 1 })));
        expect(
          records.players.map((p) => ({ userId: p.userId, joinedDay: p.joinedDay, status: p.status, bittenDays: p.bittenDays })),
        ).toEqual(written.map((a) => ({ userId: a.userId, joinedDay: 1, status: "alive", bittenDays: a.bitten ? [1] : [] })));
        expect(records.consumptions).toEqual([{ day: 1, survivors }]);
      }),
      { numRuns: 30 },
    );
  });
});

describe("投票", () => {
  it("同じ人が何度投票しても、1人1票で最後の投票先が残り、最初に投票した順に並ぶ", async () => {
    const ids = fc.constantFrom("U1", "U2", "U3", "U4");
    await fc.assert(
      fc.asyncProperty(fc.array(fc.record({ voterId: ids, targetId: ids }), { maxLength: 12 }), async (ballots) => {
        await resetDb();
        const repo = newRepo();
        const gameId = await seedGame(repo);
        await repo.batch([repo.openVote(gameId, 1, "shortage", 1)]);
        for (const b of ballots) {
          await repo.upsertVote(gameId, 1, b.voterId, b.targetId, "2026-12-14T09:00:00.000Z");
        }

        const firstOrder = [...new Set(ballots.map((b) => b.voterId))];
        const last = (voterId: string) => ballots.filter((b) => b.voterId === voterId).at(-1)!;
        expect(await repo.getVotes(gameId, 1)).toEqual(firstOrder.map(last));
      }),
      { numRuns: 30 },
    );
  });

  it("phase が vote のときだけ保存する", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    const at = "2026-12-14T09:00:00.000Z";
    expect(await repo.upsertVote(gameId, 1, "U1", "U2", at)).toBe(false);

    await repo.batch([repo.openVote(gameId, 1, "shortage", 1)]);
    expect(await repo.upsertVote(gameId, 1, "U1", "U2", at)).toBe(true);
    expect(await repo.upsertVote(gameId, 1, "U1", "U3", at)).toBe(true);
    expect(await repo.getVotes(gameId, 1)).toEqual([{ voterId: "U1", targetId: "U3" }]);

    await repo.changePhase(gameId, 1, "vote", "tallying");
    expect(await repo.upsertVote(gameId, 1, "U1", "U2", at)).toBe(false);
    expect(await repo.getVote(gameId, 1, "U1")).toEqual({ voterId: "U1", targetId: "U3" });
  });
});
