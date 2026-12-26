import { eligibleVoters, survivorsOnDay, type PlayerFacts } from "./players";
import type { Rng } from "./random";

export interface Vote {
  voter: string;
  target: string;
}

/**
 * day 日目の投票のうち、数える票: 投票できる人から、その日の生存者（自分も含む）への票。
 * 集計の前でも後でも、同じ票を返す。
 */
export const validVotes = (
  players: readonly PlayerFacts[],
  day: number,
  votes: readonly { voterId: string; targetId: string }[],
): Vote[] => {
  const voterIds = new Set(eligibleVoters(players, day).map((p) => p.userId));
  const targetIds = new Set(survivorsOnDay(players, day).map((p) => p.userId));
  return votes.filter((v) => voterIds.has(v.voterId) && targetIds.has(v.targetId)).map((v) => ({ voter: v.voterId, target: v.targetId }));
};

interface VoteCount {
  /** 候補ごとの得票数。並びは候補の順。票のない候補は 0。 */
  counts: Map<string, number>;
  /** 誰も投票しなかったとき true。 */
  noVotes: boolean;
}

/** 候補ごとの得票数を数える。候補でない人への票は数えない。 */
export const countVotes = (candidates: readonly string[], votes: readonly Vote[]): VoteCount => {
  const counts = new Map<string, number>(candidates.map((c) => [c, 0]));
  for (const { target } of votes) {
    const current = counts.get(target);
    if (current !== undefined) counts.set(target, current + 1);
  }
  return { counts, noVotes: [...counts.values()].every((n) => n === 0) };
};

/**
 * 脱落する参加者を、得票の多い順に N 人選ぶ。票のない候補も得票0として含める。
 * N 人目の枠の同票は乱数で決める。乱数は、同票で選びきれないときだけ使う。
 */
export const pickEliminated = (counts: ReadonlyMap<string, number>, eliminate: number, rng: Rng): string[] => {
  // 安定ソートなので、同票の中は候補の順のまま。乱数に渡す並びが決まる。
  const ranked = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
  const slots = Math.min(eliminate, ranked.length);
  if (slots === 0) return [];

  const boundaryCount = counts.get(ranked[slots - 1]!)!;
  const sure = ranked.filter((c) => counts.get(c)! > boundaryCount);
  const tied = ranked.filter((c) => counts.get(c) === boundaryCount);
  const remaining = slots - sure.length;
  if (tied.length === remaining) return [...sure, ...tied];

  const picked = Array.from({ length: remaining }, () => tied.splice(rng.int(tied.length), 1)[0]!);
  return [...sure, ...picked];
};
