import { eligibleVoters, survivorsOnDay } from "@/game/players";
import type { Rng } from "@/game/random";
import { countVotes, pickEliminated, validVotes, type Vote } from "@/game/vote";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { gameDay, IDS, players, seededRng, seeds } from "./arbitraries";

// 名前の種類を少なくして、同票や候補でない人への票がよく起きるようにする。
const NAMES = ["a", "b", "c", "d", "e", "f"];
const OUTSIDER = "zzz";

const candidates = fc.uniqueArray(fc.constantFrom(...NAMES), { maxLength: NAMES.length });
const votes = fc.array(fc.record({ voter: fc.constantFrom(...NAMES, OUTSIDER), target: fc.constantFrom(...NAMES, OUTSIDER) }), {
  maxLength: 12,
});
const eliminate = fc.integer({ min: 0, max: NAMES.length + 1 });

const input = fc.record({ candidates, votes, eliminate, seeds });

/** 集計の全体。得票を数えて、脱落者を選ぶ。 */
const tally = (candidates: readonly string[], votes: readonly Vote[], eliminate: number, rng: Rng) => {
  const { counts, noVotes } = countVotes(candidates, votes);
  return { counts, noVotes, eliminated: pickEliminated(counts, eliminate, rng) };
};

describe("投票の集計", () => {
  it("候補の中から重複なく、N 人（候補が足りなければ全員）が脱落する", async () => {
    await fc.assert(
      fc.property(input, ({ candidates, votes, eliminate, seeds }) => {
        const { eliminated } = tally(candidates, votes, eliminate, seededRng(seeds));
        expect(eliminated).toHaveLength(Math.min(eliminate, candidates.length));
        expect(new Set(eliminated).size).toBe(eliminated.length);
        for (const e of eliminated) expect(candidates).toContain(e);
      }),
    );
  });

  it("得票数は候補ごとの票の数で、票のない候補は 0、候補でない人への票は数えない", async () => {
    await fc.assert(
      fc.property(input, ({ candidates, votes, eliminate, seeds }) => {
        const { counts } = tally(candidates, votes, eliminate, seededRng(seeds));
        expect([...counts.keys()].sort()).toEqual([...candidates].sort());
        for (const c of candidates) {
          expect(counts.get(c)).toBe(votes.filter((v) => v.target === c).length);
        }
      }),
    );
  });

  it("脱落者は得票の多い順に並び、脱落しなかった誰よりも得票が少なくない", async () => {
    await fc.assert(
      fc.property(input, ({ candidates, votes, eliminate, seeds }) => {
        const { eliminated, counts } = tally(candidates, votes, eliminate, seededRng(seeds));
        const eliminatedCounts = eliminated.map((e) => counts.get(e)!);
        expect(eliminatedCounts).toEqual([...eliminatedCounts].sort((x, y) => y - x));
        const survivors = candidates.filter((c) => !eliminated.includes(c));
        for (const s of survivors) {
          for (const n of eliminatedCounts) expect(n).toBeGreaterThanOrEqual(counts.get(s)!);
        }
      }),
    );
  });

  it("乱数を使うのは、最後の枠と同じ得票の人が脱落しなかった人にもいるときだけ", async () => {
    await fc.assert(
      fc.property(input, ({ candidates, votes, eliminate, seeds }) => {
        const rng = seededRng(seeds);
        const { eliminated, counts } = tally(candidates, votes, eliminate, rng);
        const last = eliminated.at(-1);
        const tiedWithLast = last !== undefined && candidates.some((c) => !eliminated.includes(c) && counts.get(c) === counts.get(last));
        expect(rng.calls > 0).toBe(tiedWithLast);
      }),
    );
  });

  it("候補への票が一つもないときだけ noVotes になる", async () => {
    await fc.assert(
      fc.property(input, ({ candidates, votes, eliminate, seeds }) => {
        const { noVotes } = tally(candidates, votes, eliminate, seededRng(seeds));
        expect(noVotes).toBe(!votes.some((v) => candidates.includes(v.target)));
      }),
    );
  });

  it("同票で枠を争う人は、乱数しだいで誰でも脱落しうる", async () => {
    // 誰も投票しなければ全員が同票なので、1人を選ぶ乱数の値ごとに別の人が選ばれる。
    await fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...NAMES), { minLength: 2 }), (candidates) => {
        const chosen = candidates.map((_, i) => tally(candidates, [], 1, seededRng([i])).eliminated[0]);
        expect([...chosen].sort()).toEqual([...candidates].sort());
      }),
    );
  });
});

describe("数える票", () => {
  const ballots = fc.array(fc.record({ voterId: fc.constantFrom(...IDS), targetId: fc.constantFrom(...IDS) }), {
    maxLength: 12,
  });

  it("投票できる人から、その日の生存者（自分も含む）への票だけを、元の順番のまま数える", async () => {
    await fc.assert(
      fc.property(players, gameDay, ballots, (ps, day, bs) => {
        const voters = eligibleVoters(ps, day).map((p) => p.userId);
        const targets = survivorsOnDay(ps, day).map((p) => p.userId);
        const expected = bs
          .filter((b) => voters.includes(b.voterId) && targets.includes(b.targetId))
          .map((b) => ({ voter: b.voterId, target: b.targetId }));
        expect(validVotes(ps, day, bs)).toEqual(expected);
      }),
    );
  });
});
