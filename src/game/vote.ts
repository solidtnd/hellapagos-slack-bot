import type { Rng } from "./random";

export interface Vote {
  voter: string;
  target: string;
}

export interface TallyResult {
  /** 脱落する参加者。得票の多い順。 */
  eliminated: string[];
  /** 候補ごとの得票数。票のない候補は 0。 */
  counts: Map<string, number>;
  /** 最後の枠で同票になり、乱数で選んだとき true。 */
  tieBroken: boolean;
  /** 誰も投票しなかったとき true。 */
  noVotes: boolean;
}

/**
 * 得票の多い順に N 人を選ぶ。票のない候補も得票0として含める。
 * N 人目の枠の同票は乱数で決める。候補でない人への票は数えない。
 */
export const tallyVotes = (candidates: readonly string[], votes: readonly Vote[], eliminate: number, rng: Rng): TallyResult => {
  const counts = new Map<string, number>(candidates.map((c) => [c, 0]));
  let counted = 0;
  for (const { target } of votes) {
    const current = counts.get(target);
    if (current === undefined) continue;
    counts.set(target, current + 1);
    counted++;
  }

  // 安定ソートなので、同票の中は候補の順のまま。乱数に渡す並びが決まる。
  const ranked = [...candidates].sort((a, b) => counts.get(b)! - counts.get(a)!);
  const slots = Math.min(eliminate, ranked.length);
  if (slots <= 0) return { eliminated: [], counts, tieBroken: false, noVotes: counted === 0 };

  const boundaryCount = counts.get(ranked[slots - 1]!)!;
  const sure = ranked.filter((c) => counts.get(c)! > boundaryCount);
  const tied = ranked.filter((c) => counts.get(c) === boundaryCount);
  const remaining = slots - sure.length;

  if (tied.length === remaining) {
    return { eliminated: [...sure, ...tied], counts, tieBroken: false, noVotes: counted === 0 };
  }

  const pool = [...tied];
  const picked: string[] = [];
  for (let i = 0; i < remaining; i++) {
    const [choice] = pool.splice(rng.int(pool.length), 1);
    picked.push(choice!);
  }
  return { eliminated: [...sure, ...picked], counts, tieBroken: true, noVotes: counted === 0 };
};
