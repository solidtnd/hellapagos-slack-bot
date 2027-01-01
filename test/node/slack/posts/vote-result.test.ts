import { voteResultMessage, voteResultView } from "@/slack/posts/vote-result";
import { textOf } from "@test/node/helpers/message";
import { dayRow, player, records } from "@test/node/helpers/records";
import { describe, expect, it } from "vitest";

describe("投票の結果", () => {
  it("得票の多い順、脱落者に印、同票の抽選を書く", () => {
    const r = records({
      players: [player("U1", "A"), player("U2", "B", { status: "eliminated", eliminatedDay: 2 }), player("U3", "C")],
    });
    const view = voteResultView(r, dayRow(2, { voteKind: "shortage", eliminateCount: 1 }), [
      { voterId: "U1", targetId: "U2" },
      { voterId: "U2", targetId: "U3" },
    ]);
    expect(view.tieBroken).toBe(true);
    expect(textOf(voteResultMessage(view))).toMatchSnapshot();
  });

  it("誰も投票しなかった", () => {
    const r = records({ players: [player("U1", "A"), player("U2", "B", { status: "eliminated", eliminatedDay: 2 })] });
    const view = voteResultView(r, dayRow(2, { voteKind: "shortage", eliminateCount: 1 }), []);
    expect(textOf(voteResultMessage(view))).toContain("誰も投票しなかった");
  });

  it("同票でなければ、抽選とは書かない", () => {
    const r = records({
      players: [player("U1", "A"), player("U2", "B", { status: "eliminated", eliminatedDay: 2 }), player("U3", "C")],
    });
    const view = voteResultView(r, dayRow(2, { voteKind: "shortage", eliminateCount: 1 }), [
      { voterId: "U1", targetId: "U2" },
      { voterId: "U2", targetId: "U3" },
      { voterId: "U3", targetId: "U2" },
    ]);
    expect(textOf(voteResultMessage(view))).toContain("❌ Bさん 2票");
    expect(textOf(voteResultMessage(view))).not.toContain("抽選");
  });
});
