import { describe, expect, it } from "vitest";
import { sequenceRng } from "../../../src/game/random";
import { tallyVotes } from "../../../src/game/vote";

const v = (voter: string, target: string) => ({ voter, target });

describe("投票の集計", () => {
  it("得票の多い順に N 人が脱落する", () => {
    const result = tallyVotes(
      ["a", "b", "c", "d"],
      [v("a", "b"), v("c", "b"), v("d", "b"), v("b", "c"), v("x", "c")],
      2,
      sequenceRng([]),
    );
    expect(result.eliminated).toEqual(["b", "c"]);
    expect(result.counts.get("b")).toBe(3);
    expect(result.counts.get("c")).toBe(2);
    expect(result.counts.get("a")).toBe(0);
    expect(result.tieBroken).toBe(false);
  });

  it("乱数を使うのは N 人目の枠の同票だけ", () => {
    // b は2票で確定。c と d が1票で最後の枠を争い、乱数 1 で [c, d] の d を選ぶ。
    const result = tallyVotes(
      ["a", "b", "c", "d"],
      [v("a", "b"), v("c", "b"), v("b", "c"), v("a2", "d")],
      2,
      sequenceRng([1]),
    );
    expect(result.eliminated).toEqual(["b", "d"]);
    expect(result.tieBroken).toBe(true);
  });

  it("同票の人がちょうど枠に収まるなら乱数を使わない", () => {
    const result = tallyVotes(["a", "b", "c"], [v("a", "b"), v("b", "c")], 2, sequenceRng([]));
    expect([...result.eliminated].sort()).toEqual(["b", "c"]);
    expect(result.tieBroken).toBe(false);
  });

  it("票のない人も得票0として選ばれうる", () => {
    // b は1票。a と c は0票で2つ目の枠を争う。
    const result = tallyVotes(["a", "b", "c"], [v("a", "b")], 2, sequenceRng([0]));
    expect(result.eliminated).toEqual(["b", "a"]);
  });

  it("誰も投票しなければ、全員からランダムに N 人を選ぶ", () => {
    const result = tallyVotes(["a", "b", "c"], [], 1, sequenceRng([2]));
    expect(result.eliminated).toEqual(["c"]);
    expect(result.tieBroken).toBe(true);
    expect(result.noVotes).toBe(true);
  });

  it("候補でない人への票は数えない", () => {
    const result = tallyVotes(["a", "b"], [v("a", "zzz"), v("b", "a")], 1, sequenceRng([]));
    expect(result.eliminated).toEqual(["a"]);
    expect(result.counts.has("zzz")).toBe(false);
  });
});
