import type { NewAction } from "@/db/records";
import type { Repository } from "@/db/repository";
import { StatsRepository } from "@/db/stats";
import type { GameOutcome, VoteKind } from "@/game/survival";
import { weatherOf } from "@test/helpers/weather";
import { newAction, newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

const stats = () => new StatsRepository(env.DB);

interface GameSetup {
  /** ユーザーID → 表示名。 */
  players?: Record<string, string>;
  /** [日, アクション]。代行は isAuto で指定する。 */
  actions?: [number, NewAction][];
  votes?: { day: number; kind?: VoteKind; ballots: [voter: string, target: string][]; eliminated: string[] }[];
  /** 最後の日。 */
  days?: number;
  hurricaneDay?: number;
  /** null なら進行中のまま残す。 */
  outcome?: GameOutcome | null;
}

let month = 0;
beforeEach(() => {
  month = 0;
});

/** 1つのゲームの記録を書く。日付は、ゲームごとに月を変えて重ならないようにする。 */
const playGame = async (repo: Repository, setup: GameSetup): Promise<number> => {
  const { players = {}, actions = [], votes = [], days = 1, hurricaneDay = 12, outcome = "escaped" } = setup;
  const date = (day: number) => `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  month++;
  const gameId = await seedGame(repo, date(1), weatherOf({}, hurricaneDay));
  for (let day = 2; day <= days; day++) await repo.batch(repo.advanceDay(gameId, day, date(day)));
  await repo.batch([
    ...Object.entries(players).map(([id, name]) =>
      env.DB.prepare("INSERT INTO players (game_id, user_id, display_name, joined_day, status) VALUES (?, ?, ?, 1, 'alive')").bind(
        gameId,
        id,
        name,
      ),
    ),
    ...actions.map(([day, a]) => repo.insertAction(gameId, day, a)),
  ]);
  for (const { day, kind = "shortage", ballots, eliminated } of votes) {
    await repo.batch([repo.openVote(gameId, day, kind, eliminated.length)]);
    for (const [voter, target] of ballots) await repo.upsertVote(gameId, day, voter, target, "2026-12-14T09:00:00.000Z");
    await repo.batch([...repo.eliminatePlayers(gameId, eliminated, day), repo.setPhase(gameId, day, "closed")]);
  }
  if (outcome === null) return gameId;
  await repo.batch([
    outcome === "escaped" ? repo.escapeAllAlive(gameId) : repo.eliminateAllAlive(gameId, days),
    repo.finishGame(gameId, outcome, date(days)),
  ]);
  return gameId;
};

const fish = (userId: string, food: number, partial: Partial<NewAction> = {}) => newAction(userId, { foodDelta: food, ...partial });
const wood = (userId: string, extra: 0 | 1 | 2 | 3 | 4 | 5, bitten = false, partial: Partial<NewAction> = {}) =>
  newAction(userId, { kind: "wood", woodExtra: extra, bitten, foodDelta: 0, woodDelta: bitten ? 1 : 1 + extra, ...partial });

const personOf = async (name: string) => (await stats().people()).find((p) => p.name === name)!;

describe("対象のゲーム", () => {
  it("進行中のゲームのアクション、参加、得票は、どの集計にも入らない", async () => {
    const repo = newRepo();
    const finished = { players: { U1: "A", U2: "B" }, actions: [[1, fish("U1", 2)]] as [number, NewAction][] };
    await playGame(repo, finished);
    const read = async () => {
      const s = stats();
      return { games: await s.games(), people: await s.people(), me: await s.person("U1"), trends: await s.trends() };
    };
    const before = await read();

    await playGame(repo, {
      players: { U1: "A2", U2: "B2", U3: "C" },
      actions: [
        [1, fish("U1", 3)],
        [1, wood("U2", 5)],
      ],
      votes: [
        {
          day: 1,
          ballots: [
            ["U1", "U2"],
            ["U2", "U3"],
            ["U3", "U1"],
          ],
          eliminated: ["U2"],
        },
      ],
      hurricaneDay: 1,
      outcome: null,
    });
    // 保存した集計が使われると、漏れていても気づけない
    await env.DB.prepare("DELETE FROM saved_stats").run();
    expect(await read()).toEqual(before);
    expect(await stats().person("U3")).toBeNull();
  });

  it("終わったゲームがないとき、どの集計も空になる", async () => {
    await playGame(newRepo(), { players: { U1: "A" }, actions: [[1, fish("U1", 2)]], outcome: null });
    const s = stats();
    expect(await s.hasFinishedGame()).toBe(false);
    expect(await s.games()).toEqual([]);
    expect(await s.people()).toEqual([]);
    expect(await s.person("U1")).toBeNull();
    expect(await s.trends()).toEqual({ wood: [], actions: [], hurricaneDays: [], votedOutDays: [] });
  });
});

describe("ゲームごとの記録", () => {
  it("新しい順に、参加、脱出、代行を含む物資、いかだの席数を返す", async () => {
    const repo = newRepo();
    const first = await playGame(repo, { outcome: "no_players", days: 6 });
    const second = await playGame(repo, {
      players: { U1: "A", U2: "B" },
      actions: [
        [1, fish("U1", 2)],
        [1, wood("U2", 5)],
        [2, fish("U1", 3, { isAuto: true })],
        [2, newAction("U2", { kind: "water", foodDelta: 0, waterDelta: 2, isAuto: true })],
        [3, wood("U1", 5)],
        [3, wood("U2", 0, false, { isAuto: true })],
      ],
      votes: [{ day: 2, ballots: [["U1", "U2"]], eliminated: ["U2"] }],
      days: 3,
    });
    expect(await stats().hasFinishedGame()).toBe(true);
    expect(await stats().games()).toEqual([
      {
        id: second,
        outcome: "escaped",
        days: 3,
        startedOn: "2026-02-01",
        endedOn: "2026-02-03",
        players: 2,
        escaped: 1,
        food: 5,
        water: 2,
        wood: 13,
        rafts: 2,
      },
      {
        id: first,
        outcome: "no_players",
        days: 6,
        startedOn: "2026-01-01",
        endedOn: "2026-01-06",
        players: 0,
        escaped: 0,
        food: 0,
        water: 0,
        wood: 0,
        rafts: 0,
      },
    ]);
  });
});

describe("人ごとの記録", () => {
  it("脱落した人は投票での脱落に、脱落しなかった人は得票に数える", async () => {
    const gameId = await playGame(newRepo(), {
      players: { U1: "A", U2: "B", U3: "C" },
      votes: [
        {
          day: 1,
          ballots: [
            ...["V1", "V2", "V3", "V4", "V5"].map((v): [string, string] => [v, "U1"]),
            ...["V6", "V7", "V8", "V9"].map((v): [string, string] => [v, "U2"]),
          ],
          eliminated: ["U1"],
        },
      ],
    });
    expect(await personOf("A")).toMatchObject({ votedOut: 1, escaped: 0, closestCall: null });
    expect(await personOf("B")).toMatchObject({ votedOut: 0, escaped: 1, closestCall: { value: 4, gameId } });
    expect(await personOf("C")).toMatchObject({ votedOut: 0, closestCall: null });
  });

  it("同票の抽選で助かった人の得票も数え、後の投票で脱落しても残る", async () => {
    const gameId = await playGame(newRepo(), {
      players: { U1: "A", U2: "B", U3: "C" },
      votes: [
        {
          day: 1,
          ballots: [
            ["U1", "U2"],
            ["V1", "U2"],
            ["U2", "U1"],
            ["U3", "U1"],
          ],
          eliminated: ["U1"],
        },
        { day: 2, ballots: [["U3", "U2"]], eliminated: ["U2"] },
      ],
      days: 2,
    });
    expect(await personOf("B")).toMatchObject({ votedOut: 1, closestCall: { value: 2, gameId } });
  });

  it("全滅と嵐での全員敗北で脱落した人は、投票での脱落に数えない", async () => {
    const repo = newRepo();
    await playGame(repo, { players: { U1: "A" }, outcome: "all_dead" });
    await playGame(repo, { players: { U1: "A" }, outcome: "hurricane_lost", hurricaneDay: 1 });
    expect(await personOf("A")).toMatchObject({ joined: 2, escaped: 0, votedOut: 0 });
    expect(await stats().person("U1")).toMatchObject({ joined: 2, votedOut: 0 });
    expect((await stats().trends()).votedOutDays).toEqual([]);
  });

  it("代行のアクションは数えないが、代行だけで過ごして脱出しても脱出の回数に入る", async () => {
    await playGame(newRepo(), { players: { U1: "A" }, actions: [[1, fish("U1", 3, { isAuto: true })]] });
    expect(await personOf("A")).toMatchObject({ joined: 1, escaped: 1, bestFood: null, firstActs: 0 });
    expect(await stats().person("U1")).toMatchObject({ joined: 1, escaped: 1, food: 0 });
  });

  it("名前は、最後に参加したゲームでの表示名になる", async () => {
    const repo = newRepo();
    await playGame(repo, { players: { U1: "前の名前" } });
    await playGame(repo, { players: { U1: "後の名前" } });
    await playGame(repo, { players: { U2: "B" } });
    expect((await stats().people()).map((p) => p.name).sort()).toEqual(["B", "後の名前"]);
  });

  it("1ゲームでの最多を返し、2つのゲームで同じなら新しいほうにする", async () => {
    const repo = newRepo();
    await playGame(repo, {
      players: { U1: "A" },
      actions: [
        [1, fish("U1", 3)],
        [2, fish("U1", 2)],
        [3, wood("U1", 5)],
      ],
      days: 3,
    });
    const second = await playGame(repo, { players: { U1: "A" }, actions: [[1, fish("U1", 5)]] });
    await playGame(repo, { players: { U1: "A" }, actions: [[1, fish("U1", 1)]] });
    expect(await personOf("A")).toMatchObject({
      bestFood: { value: 5, gameId: second },
      bestWood: { value: 6, gameId: second - 1 },
    });
  });

  it("その日最初にアクションした、代行でない1人だけを一番乗りにする", async () => {
    await playGame(newRepo(), {
      players: { U1: "A", U2: "B", U3: "C" },
      actions: [
        [1, fish("U1", 1, { createdAt: "2026-12-14T02:00:00.000Z" })],
        [1, fish("U2", 1, { createdAt: "2026-12-14T01:00:00.000Z" })],
        [1, fish("U3", 1, { createdAt: "2026-12-14T00:00:00.000Z", isAuto: true })],
        // 同じ時刻なら、先に書かれた行
        [2, fish("U3", 1, { createdAt: "2026-12-15T00:00:00.000Z" })],
        [2, fish("U1", 1, { createdAt: "2026-12-15T00:00:00.000Z" })],
      ],
      days: 2,
    });
    expect((await stats().people()).map((p) => [p.name, p.firstActs]).sort()).toEqual([
      ["A", 0],
      ["B", 1],
      ["C", 1],
    ]);
  });

  it("伐採の追加の合計、咬まれた回数、追加5本の成功を、ゲームをまたいで数える", async () => {
    const repo = newRepo();
    await playGame(repo, {
      players: { U1: "A" },
      actions: [
        [1, wood("U1", 5)],
        [2, wood("U1", 5, true)],
      ],
      days: 2,
    });
    await playGame(repo, { players: { U1: "A" }, actions: [[1, wood("U1", 5)]] });
    expect(await personOf("A")).toMatchObject({ extraTotal: 15, bitten: 1, bigWins: 2 });
  });

  it("本人の記録は、自分のアクションだけを合計する", async () => {
    const repo = newRepo();
    await playGame(repo, {
      players: { U1: "A", U2: "B" },
      actions: [
        [1, fish("U1", 2)],
        [1, fish("U2", 3)],
        [2, newAction("U1", { kind: "water", foodDelta: 0, waterDelta: 3 })],
      ],
      votes: [{ day: 2, ballots: [["U2", "U1"]], eliminated: ["U1"] }],
      days: 2,
    });
    await playGame(repo, { players: { U1: "A" }, actions: [[1, wood("U1", 2, true)]] });
    expect(await stats().person("U1")).toEqual({ joined: 2, escaped: 1, votedOut: 1, food: 2, water: 3, wood: 1, bitten: 1 });
    expect(await stats().person("U9")).toBeNull();
  });
});

describe("傾向", () => {
  it("代行を除いて、追加の数ごとの成否と、アクションの回数を数える", async () => {
    await playGame(newRepo(), {
      players: { U1: "A", U2: "B", U3: "C" },
      actions: [
        [1, wood("U1", 3)],
        [1, wood("U2", 3, true)],
        [1, wood("U3", 0, false, { isAuto: true })],
        [2, wood("U1", 0)],
        [2, fish("U2", 1)],
        [2, fish("U3", 1, { isAuto: true })],
      ],
      days: 2,
    });
    const { wood: byExtra, actions } = await stats().trends();
    expect(byExtra).toEqual([
      { extra: 0, tries: 1, safe: 1 },
      { extra: 3, tries: 2, safe: 1 },
    ]);
    expect(actions).toEqual([
      { kind: "fish", count: 1 },
      { kind: "wood", count: 3 },
    ]);
  });

  it("嵐の日は、嵐の前に終わったゲームを数えない", async () => {
    const repo = newRepo();
    await playGame(repo, { players: { U1: "A" }, days: 8, hurricaneDay: 10 });
    await playGame(repo, { players: { U1: "A" }, days: 7, hurricaneDay: 7 });
    expect((await stats().trends()).hurricaneDays).toEqual([{ day: 7, count: 1 }]);
  });

  it("投票で脱落した人を、日ごとに数える", async () => {
    await playGame(newRepo(), {
      players: { U1: "A", U2: "B", U3: "C", U4: "D" },
      votes: [
        { day: 1, ballots: [], eliminated: ["U1", "U2"] },
        { day: 3, ballots: [], eliminated: ["U3"] },
      ],
      days: 3,
    });
    expect((await stats().trends()).votedOutDays).toEqual([
      { day: 1, count: 2 },
      { day: 3, count: 1 },
    ]);
  });
});

describe("集計の保存", () => {
  const readSaved = async () => {
    const s = stats();
    return { games: await s.games(), people: await s.people(), trends: await s.trends() };
  };
  /** 投票、嵐、咬まれた伐採があり、記録のない項目が null になる人もいるゲーム。 */
  const setup: GameSetup = {
    players: { U1: "A", U2: "B", U3: "C" },
    actions: [
      [1, fish("U1", 2)],
      [1, wood("U2", 3, true)],
    ],
    votes: [
      {
        day: 1,
        ballots: [
          ["U1", "U2"],
          ["U3", "U2"],
          ["U2", "U1"],
        ],
        eliminated: ["U2"],
      },
    ],
    days: 2,
    hurricaneDay: 2,
  };
  /** どの集計も、し直せば値が変わるように、記録を直接書き換える。 */
  const rewriteActions = () => env.DB.prepare("UPDATE actions SET kind = 'water', food_delta = 9 WHERE user_id = 'U1'").run();

  it("2回目は保存した集計を返し、本人の記録だけは毎回集計する", async () => {
    await playGame(newRepo(), setup);
    const first = await readSaved();
    expect(first.people.find((p) => p.name === "C")).toMatchObject({ bestFood: null, closestCall: null });
    expect(first.trends).toMatchObject({ hurricaneDays: [{ day: 2, count: 1 }], votedOutDays: [{ day: 1, count: 1 }] });

    await rewriteActions();
    expect(await readSaved()).toEqual(first);
    expect(await stats().person("U1")).toMatchObject({ food: 9 });
  });

  it("別のゲームが終わると、そのゲームを含めて集計し直す", async () => {
    const repo = newRepo();
    const first = await playGame(repo, setup);
    await readSaved();
    const second = await playGame(repo, setup);

    const { games, people, trends } = await readSaved();
    expect(games.map((g) => g.id)).toEqual([second, first]);
    expect(people.map((p) => p.joined)).toEqual([2, 2, 2]);
    expect(trends.hurricaneDays).toEqual([{ day: 2, count: 2 }]);
  });

  it("集計の途中で別のゲームが終わっても、次に読むときに集計し直す", async () => {
    const repo = newRepo();
    const first = await playGame(repo, setup);
    /** 集計の行を読んだ直後に、別のゲームを終わらせる D1。 */
    const db = {
      prepare: (sql: string) => {
        const statement = env.DB.prepare(sql);
        if (!sql.includes("FROM games g")) return statement;
        return {
          all: async () => {
            const result = await statement.all();
            await playGame(repo, setup);
            return result;
          },
        };
      },
    } as unknown as D1Database;
    expect((await new StatsRepository(db).games()).map((g) => g.id)).toEqual([first]);
    expect(await stats().games()).toHaveLength(2);
  });

  it("次のゲームが始まってアクションがあっただけでは、集計し直さない", async () => {
    const repo = newRepo();
    await playGame(repo, setup);
    const first = await readSaved();
    await rewriteActions();
    await playGame(repo, { ...setup, votes: [], outcome: null });
    expect(await readSaved()).toEqual(first);
  });

  it("保存した集計のバージョンが違えば、集計し直して上書きする", async () => {
    await playGame(newRepo(), setup);
    const first = await readSaved();
    const rows = async () => (await env.DB.prepare("SELECT * FROM saved_stats ORDER BY id").all()).results;
    const saved = await rows();
    expect(saved.map((r) => r.id)).toEqual(["games", "people", "trends"]);

    await env.DB.prepare("UPDATE saved_stats SET version = version - 1, content = '[]'").run();
    expect(await readSaved()).toEqual(first);
    expect(await rows()).toEqual(saved);
  });
});
