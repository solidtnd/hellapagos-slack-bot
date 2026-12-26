import { EPHEMERAL } from "@/slack/handlers/reply";
import { voteModal } from "@/slack/modals";
import { eveningMessage, eveningView } from "@/slack/posts/evening";
import { gameResultMessage, gameResultView } from "@/slack/posts/game-result";
import { morningMessage, morningView } from "@/slack/posts/morning";
import { fishText, joinedText, waterText, woodText } from "@/slack/posts/thread";
import { voteResultMessage, voteResultView } from "@/slack/posts/vote-result";
import { san } from "@/slack/wording";
import { textOf } from "@test/node/helpers/message";
import { action, dayRow, game, player, records } from "@test/node/helpers/records";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

const HOME_URL = "slack://app?team=T1&id=A1&tab=home";

// 表示名はユーザーが自由に付けるので、そのまま mrkdwn に入れると全体へのメンションや偽のリンクになりうる
describe("名前の表示", () => {
  const RAW = "<!channel>&<https://example.com|x>";
  const ESCAPED = "&lt;!channel&gt;&amp;&lt;https://example.com|x&gt;";

  it.each([
    [
      "朝の投稿の生存者と脱落者",
      () =>
        textOf(
          morningMessage(
            morningView(
              records({
                game: game({ currentDay: 3 }),
                players: [player("U1", RAW), player("U2", RAW, { status: "eliminated", eliminatedDay: 2 })],
              }),
              3,
              true,
            ),
          ),
        ),
    ],
    [
      "夕方の投稿の代行",
      () =>
        textOf(
          eveningMessage(
            eveningView(
              records({
                game: game({ currentDay: 2 }),
                players: [player("U1", RAW)],
                actions: [action("U1", 2, { isAuto: true })],
                consumptions: [{ day: 2, survivors: 1 }],
              }),
              dayRow(2, { phase: "closed" }),
              [],
            ),
          ),
        ),
    ],
    [
      "投票の結果",
      () =>
        textOf(
          voteResultMessage(
            voteResultView(
              records({
                players: [player("U1", "A"), player("U2", RAW, { status: "eliminated", eliminatedDay: 2 })],
              }),
              dayRow(2, { voteKind: "shortage", eliminateCount: 1 }),
              [{ voterId: "U1", targetId: "U2" }],
            ),
          ),
        ),
    ],
    [
      "ゲームの結果",
      () =>
        textOf(
          gameResultMessage(
            gameResultView(
              records({
                game: game({ status: "finished", outcome: "escaped", currentDay: 9 }),
                players: [player("U1", RAW, { status: "escaped" }), player("U2", RAW, { status: "eliminated", eliminatedDay: 4 })],
              }),
            ),
            HOME_URL,
          ),
        ),
    ],
    ["参加", () => joinedText(RAW, 2, 2)],
    ["釣り", () => fishText(RAW, 3)],
    ["水汲み", () => waterText(RAW, 2)],
    ["伐採", () => woodText(RAW, 2, 1, true, true)],
    ["投票の受付", () => EPHEMERAL.voted(RAW)],
  ])("%s: & < > を実体参照にする", (_, text) => {
    expect(text()).toContain(`${ESCAPED}さん`);
    expect(text()).not.toContain("<!channel>");
  });

  it("どんな名前でも < と > が残らず、Slack が実体参照を戻すと元の名前になる", async () => {
    const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    await fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom("<", ">", "&", "a", "あ", ";", "l", "t", "g", "m", "p") }), (name) => {
        const text = san(name);
        expect(text).not.toMatch(/[<>]/);
        expect(unescape(text)).toBe(`${name}さん`);
      }),
    );
  });

  // モーダルの選択肢は plain_text なので、実体参照にすると「&lt;」がそのまま見える
  it("投票のモーダルの選択肢には、名前をそのまま出す", () => {
    const view = voteModal(
      { gameId: 3, day: 2 },
      { candidates: [{ userId: "U2", name: RAW }], voterId: "U1", eliminate: 1, currentTargetId: null },
    );
    const input = view.blocks.find((b) => b.type === "input");
    if (input?.type !== "input" || input.element.type !== "static_select") throw new Error("セレクトメニューがない");
    expect(input.element.options?.[0]?.text.text).toBe(`${RAW}さん`);
  });
});
