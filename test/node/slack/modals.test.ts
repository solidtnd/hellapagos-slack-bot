import { decodeDayRef } from "@/slack/ids";
import { voteModal, woodModal } from "@/slack/modals";
import { describe, expect, it } from "vitest";

describe("モーダル", () => {
  it("伐採: 選択肢は0〜5本で、咬まれる確率を表示する", () => {
    const view = woodModal({ gameId: 3, day: 2 }, false);
    const input = view.blocks.find((b) => b.type === "input");
    expect(input?.type === "input" && input.element.type === "radio_buttons" && input.element.options.map((o) => o.text.text)).toEqual([
      "追加0本（安全）",
      "追加1本（咬まれる確率 17%）",
      "追加2本（咬まれる確率 33%）",
      "追加3本（咬まれる確率 50%）",
      "追加4本（咬まれる確率 67%）",
      "追加5本（咬まれる確率 83%）",
    ]);
    expect(decodeDayRef(view.private_metadata)).toEqual({ gameId: 3, day: 2 });
  });

  it("投票: 渡した候補が並び、前回の投票先が初期値になる", () => {
    const view = voteModal(
      { gameId: 3, day: 2 },
      {
        candidates: [
          { userId: "U2", name: "B" },
          { userId: "U3", name: "C" },
        ],
        voterId: "U2",
        eliminate: 2,
        currentTargetId: "U3",
      },
    );
    const input = view.blocks.find((b) => b.type === "input");
    if (input?.type !== "input" || input.element.type !== "static_select") throw new Error("セレクトメニューがない");
    expect(input.element.options?.map((o) => o.value)).toEqual(["U2", "U3"]);
    expect(input.element.initial_option?.value).toBe("U3");
    expect(input.element.options?.map((o) => o.text.text)).toEqual(["Bさん（自分）", "Cさん"]);
    expect(JSON.stringify(view.blocks)).toContain("得票の多い順に 2人が犠牲になります");
  });

  it("伐採: 咬まれたときにできなくなることを書く。嵐の日は翌日が来ないので、投票だけを書く", () => {
    const textFor = (hurricane: boolean) => JSON.stringify(woodModal({ gameId: 3, day: 2 }, hurricane).blocks);
    expect(textFor(false)).toContain("今日の投票と、翌営業日のアクションができない。");
    expect(textFor(true)).toContain("今日の投票ができない。");
    expect(textFor(true)).not.toContain("翌営業日");
  });
});
