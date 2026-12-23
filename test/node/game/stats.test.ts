import { luckRanking, rankTop, summarizeGames, survivalRanking, titleWinners, type GameStats, type PersonStats } from "@/game/stats";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

const person = (name: string, partial: Partial<PersonStats> = {}): PersonStats => {
  return {
    name,
    joined: 1,
    escaped: 0,
    votedOut: 0,
    bitten: 0,
    extraTotal: 0,
    bigWins: 0,
    firstActs: 0,
    bestFood: null,
    bestWater: null,
    bestWood: null,
    closestCall: null,
    ...partial,
  };
};

const gameStats = (id: number, partial: Partial<GameStats> = {}): GameStats => {
  return {
    id,
    outcome: "escaped",
    days: 9,
    startedOn: "2026-12-01",
    endedOn: "2026-12-11",
    players: 0,
    escaped: 0,
    food: 0,
    water: 0,
    wood: 0,
    rafts: 0,
    ...partial,
  };
};

const namesByRank = (places: { rank: number; people: PersonStats[] }[]) => places.map((p) => [p.rank, p.people.map((x) => x.name)]);

describe("順位付け", () => {
  // 値の種類を少なくして、同じ値がよく起きるようにする
  const items = fc.array(fc.record({ id: fc.nat(), score: fc.integer({ min: 0, max: 5 }) }), { maxLength: 12 });
  const byScore = (a: { score: number }, b: { score: number }) => a.score - b.score;

  it("同じ順位の値は等しく、上の順位の値は下の順位の値より大きい", async () => {
    await fc.assert(
      fc.property(items, (items) => {
        const places = rankTop(items, byScore, 3);
        for (const { people } of places) expect(new Set(people.map((p) => p.score)).size).toBe(1);
        const scores = places.map((p) => p.people[0]!.score);
        for (let i = 1; i < scores.length; i++) expect(scores[i - 1]).toBeGreaterThan(scores[i]!);
      }),
    );
  });

  it("順位は、自分より値の大きい人の数に1を足したもので、3位までの全員が載る", async () => {
    await fc.assert(
      fc.property(items, (items) => {
        const rankOf = (score: number) => items.filter((i) => i.score > score).length + 1;
        const places = rankTop(items, byScore, 3);
        for (const { rank, people } of places) for (const p of people) expect(rank).toBe(rankOf(p.score));
        expect(places.flatMap((p) => p.people)).toHaveLength(items.filter((i) => rankOf(i.score) <= 3).length);
      }),
    );
  });

  it("入力の並びを変えても、順位と人の組は変わらない", async () => {
    const shuffled = items.chain((items) => fc.tuple(fc.constant(items), fc.shuffledSubarray(items, { minLength: items.length })));
    await fc.assert(
      fc.property(shuffled, ([items, other]) => {
        const pairs = (list: typeof items) =>
          rankTop(list, byScore, 3)
            .flatMap(({ rank, people }) => people.map((p) => `${rank}:${p.score}:${p.id}`))
            .sort();
        expect(pairs(other)).toEqual(pairs(items));
      }),
    );
  });
});

describe("生存率ランキング", () => {
  it("3回以上参加した人だけを、脱出した割合の高い順に並べる", () => {
    const places = survivalRanking([
      person("1回で脱出", { joined: 1, escaped: 1 }),
      person("3回中2回", { joined: 3, escaped: 2 }),
      person("4回中4回", { joined: 4, escaped: 4 }),
    ]);
    expect(namesByRank(places)).toEqual([
      [1, ["4回中4回"]],
      [2, ["3回中2回"]],
    ]);
  });

  it("同じ割合なら、参加した回数の多い人が上になる", () => {
    const places = survivalRanking([person("4回中2回", { joined: 4, escaped: 2 }), person("6回中3回", { joined: 6, escaped: 3 })]);
    expect(namesByRank(places)).toEqual([
      [1, ["6回中3回"]],
      [2, ["4回中2回"]],
    ]);
  });
});

describe("強運ランキング", () => {
  it("追加3の伐採を4回して1回咬まれた人は、確率どおりの2回より1回少ない", () => {
    expect(luckRanking([person("A", { extraTotal: 12, bitten: 1 })])).toEqual([
      { rank: 1, people: [expect.objectContaining({ luck: 1 })] },
    ]);
  });

  it("確率どおりの人と、それより多く咬まれた人は載せない", () => {
    const places = luckRanking([
      person("確率どおり", { extraTotal: 6, bitten: 1 }),
      person("不運", { extraTotal: 5, bitten: 1 }),
      person("挑戦なし"),
    ]);
    expect(places).toEqual([]);
  });
});

describe("称号", () => {
  it("値が最も大きい人を選び、同じ値の人は全員を選ぶ", () => {
    const winners = titleWinners([person("A", { escaped: 2 }), person("B", { escaped: 1 }), person("C", { escaped: 2 })]);
    expect(winners.escaped).toEqual([
      { name: "A", value: 2, gameId: null },
      { name: "C", value: 2, gameId: null },
    ]);
  });

  it("1ゲームまたは1回の投票での記録には、人ごとのゲームが付く", () => {
    const winners = titleWinners([
      person("A", { bestFood: { value: 14, gameId: 5 }, closestCall: { value: 4, gameId: 2 } }),
      person("B", { bestFood: { value: 14, gameId: 3 } }),
    ]);
    expect(winners.fishing).toEqual([
      { name: "A", value: 14, gameId: 5 },
      { name: "B", value: 14, gameId: 3 },
    ]);
    expect(winners.closestCall).toEqual([{ name: "A", value: 4, gameId: 2 }]);
  });

  it("全員の値が0の称号は、該当者なしになる", () => {
    const winners = titleWinners([person("A", { bestWater: { value: 0, gameId: 1 } }), person("B")]);
    expect(winners.water).toEqual([]);
    expect(winners.bitten).toEqual([]);
    expect(winners.closestCall).toEqual([]);
  });
});

describe("みんなの記録", () => {
  it("参加者なしのゲームは、ゲーム数に入り、成功率の分母には入らない", () => {
    const summary = summarizeGames([
      gameStats(3, { outcome: "no_players", days: 6 }),
      gameStats(2, { days: 8, players: 10, escaped: 7, food: 30, water: 20, wood: 50, rafts: 8 }),
      gameStats(1, { outcome: "all_dead", days: 4, players: 12, food: 5, water: 6, wood: 7, rafts: 1 }),
    ]);
    expect(summary).toEqual({
      games: 3,
      played: 2,
      escapedGames: 1,
      allDead: 1,
      hurricaneLost: 0,
      fastestEscape: 8,
      mostRafts: 8,
      mostPlayers: 12,
      joined: 22,
      escaped: 7,
      food: 35,
      water: 26,
      wood: 57,
    });
  });

  it("脱出したゲームがなければ、最短の脱出日数はない", () => {
    expect(summarizeGames([gameStats(1, { outcome: "hurricane_lost" })]).fastestEscape).toBeNull();
  });
});
