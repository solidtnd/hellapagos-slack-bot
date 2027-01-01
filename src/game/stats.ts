/**
 * 終わったゲームの記録から、ランキング、称号、全体の記録を求めるルール。
 * 人ごと、ゲームごとの合計は SQL で求めておき、ここでは順位と対象の条件だけを決める。
 */

import { BITE_ODDS, type ActionKind } from "./constants";
import type { GameOutcome } from "./survival";

/** 1ゲーム、または1回の投票での記録と、そのゲーム。 */
export interface GameBest {
  value: number;
  gameId: number;
}

/** 1人の、終わったゲーム全部の記録。参加、脱出、投票での脱落のほかは、bot の代行を除く。 */
export interface PersonStats {
  /** 最後に参加したゲームでの表示名。 */
  name: string;
  joined: number;
  escaped: number;
  /** 投票で脱落した回数。 */
  votedOut: number;
  bitten: number;
  /** 伐採で挑戦した追加の数の合計。 */
  extraTotal: number;
  /** 追加の最大の数に成功した回数。 */
  bigWins: number;
  /** その日最初にアクションした回数。 */
  firstActs: number;
  bestFood: GameBest | null;
  bestWater: GameBest | null;
  bestWood: GameBest | null;
  /** 脱落しなかった投票での、最も多い得票。 */
  closestCall: GameBest | null;
}

export interface MyStats {
  joined: number;
  escaped: number;
  votedOut: number;
  food: number;
  water: number;
  wood: number;
  bitten: number;
}

/** 1つの終わったゲーム。物資は bot の代行の分も含む。 */
export interface GameStats {
  id: number;
  outcome: GameOutcome;
  /** 最後の日（かかった日数）。 */
  days: number;
  startedOn: string;
  endedOn: string;
  players: number;
  escaped: number;
  food: number;
  water: number;
  wood: number;
  /** いかだの席数。 */
  rafts: number;
}

/** アクションの傾向。どれも、1回もない項目は含まない。 */
export interface Trends {
  /** 伐採の追加の数ごとの、伐採した回数と咬まれなかった回数。追加の数の順。 */
  wood: { extra: number; tries: number; safe: number }[];
  actions: { kind: ActionKind; count: number }[];
  hurricaneDays: { day: number; count: number }[];
  votedOutDays: { day: number; count: number }[];
}

export interface Place<T> {
  rank: number;
  people: T[];
}

/** ランキングに載せる順位。 */
const RANKING_PLACES = 3;

/** 生存率ランキングの対象になる参加の回数。1、2回の参加で割合が100%になった人が並ぶのを防ぐ。 */
export const SURVIVAL_MIN_JOINED = 3;

/** 大きい順に places 位まで。同じ値の人は同じ順位にまとめ、次の順位はその人数だけ飛ばす。 */
export const rankTop = <T>(items: readonly T[], compare: (a: T, b: T) => number, places: number): Place<T>[] => {
  const result: Place<T>[] = [];
  for (const [i, item] of [...items].sort((a, b) => compare(b, a)).entries()) {
    const last = result.at(-1);
    if (last && compare(last.people[0]!, item) === 0) last.people.push(item);
    else if (i < places) result.push({ rank: i + 1, people: [item] });
    else break;
  }
  return result;
};

/** 脱出した割合の高い順。同じ割合なら、参加した回数の多い人が上。 */
export const survivalRanking = (people: readonly PersonStats[]): Place<PersonStats>[] => {
  return rankTop(
    people.filter((p) => p.joined >= SURVIVAL_MIN_JOINED),
    // 割り算の誤差で同じ割合が別の順位にならないよう、整数のまま比べる
    (a, b) => a.escaped * b.joined - b.escaped * a.joined || a.joined - b.joined,
    RANKING_PLACES,
  );
};

/** 伐採で咬まれた回数が、確率どおりの場合よりどれだけ少ないかの順。少なくない人は載せない。 */
export const luckRanking = (people: readonly PersonStats[]): Place<PersonStats & { luck: number }>[] => {
  // 追加 k で咬まれる確率は k / BITE_ODDS。小数の誤差を避けるため、順位は BITE_ODDS 倍した整数で決める
  const score = (p: PersonStats) => p.extraTotal - BITE_ODDS * p.bitten;
  return rankTop(
    people.filter((p) => score(p) > 0).map((p) => ({ ...p, luck: score(p) / BITE_ODDS })),
    (a, b) => score(a) - score(b),
    RANKING_PLACES,
  );
};

export type TitleKey =
  "fishing" | "water" | "wood" | "escaped" | "joined" | "bitten" | "votedOut" | "bigWins" | "closestCall" | "firstActs";

export interface TitleWinner {
  name: string;
  value: number;
  /** 1ゲーム、または1回の投票での記録なら、そのゲーム。 */
  gameId: number | null;
}

/** 称号ごとの1位の人。値が0の人は選ばない。 */
export const titleWinners = (people: readonly PersonStats[]): Record<TitleKey, TitleWinner[]> => {
  const winners = (record: (p: PersonStats) => number | GameBest | null): TitleWinner[] => {
    const entries = people.map((p): TitleWinner => {
      const r = record(p);
      return typeof r === "number" ? { name: p.name, value: r, gameId: null } : { name: p.name, value: 0, gameId: null, ...r };
    });
    const [first] = rankTop(
      entries.filter((e) => e.value > 0),
      (a, b) => a.value - b.value,
      1,
    );
    return first?.people ?? [];
  };
  return {
    fishing: winners((p) => p.bestFood),
    water: winners((p) => p.bestWater),
    wood: winners((p) => p.bestWood),
    escaped: winners((p) => p.escaped),
    joined: winners((p) => p.joined),
    bitten: winners((p) => p.bitten),
    votedOut: winners((p) => p.votedOut),
    bigWins: winners((p) => p.bigWins),
    closestCall: winners((p) => p.closestCall),
    firstActs: winners((p) => p.firstActs),
  };
};

interface Summary {
  games: number;
  /** 参加者のいたゲームの数。脱出成功率の分母。 */
  played: number;
  escapedGames: number;
  allDead: number;
  hurricaneLost: number;
  /** 一度も脱出していなければ null。 */
  fastestEscape: number | null;
  mostRafts: number;
  mostPlayers: number;
  /** 参加した延べ人数。 */
  joined: number;
  /** 脱出した延べ人数。 */
  escaped: number;
  food: number;
  water: number;
  wood: number;
}

/** 終わったゲーム全部の記録。games は1つ以上。 */
export const summarizeGames = (games: readonly GameStats[]): Summary => {
  const count = (outcome: GameOutcome) => games.filter((g) => g.outcome === outcome).length;
  const sum = (key: "players" | "escaped" | "food" | "water" | "wood") => games.reduce((total, g) => total + g[key], 0);
  const escapeDays = games.filter((g) => g.outcome === "escaped").map((g) => g.days);
  return {
    games: games.length,
    played: games.length - count("no_players"),
    escapedGames: count("escaped"),
    allDead: count("all_dead"),
    hurricaneLost: count("hurricane_lost"),
    fastestEscape: escapeDays.length > 0 ? Math.min(...escapeDays) : null,
    mostRafts: Math.max(...games.map((g) => g.rafts)),
    mostPlayers: Math.max(...games.map((g) => g.players)),
    joined: sum("players"),
    escaped: sum("escaped"),
    food: sum("food"),
    water: sum("water"),
    wood: sum("wood"),
  };
};
