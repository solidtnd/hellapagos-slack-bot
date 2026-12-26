import { eveningMessage } from "@/slack/blocks/evening";
import { voteModal, woodModal } from "@/slack/blocks/modals";
import { morningMessage } from "@/slack/blocks/morning";
import { gameResultMessage, voteResultMessage } from "@/slack/blocks/result";
import { fishText, joinedText, waterText, woodText } from "@/slack/blocks/thread";
import { decodeDayRef } from "@/slack/ids";
import { EPHEMERAL, san } from "@/slack/messages";
import type { Block, Message } from "@/slack/port";
import { eveningView, gameResultView, morningView, voteResultView } from "@/slack/views";
import { weatherOf } from "@test/helpers/weather";
import * as fc from "fast-check";
import type { Button } from "slack-edge";
import { describe, expect, it } from "vitest";
import { action, dayRow, game, player, records } from "./fixtures";

const HOME_URL = "slack://app?team=T1&id=A1&tab=home";

/** 投稿のテキスト部分をつなげる（表示の確認用）。 */
const textOf = (message: Message): string => {
  return (message.blocks ?? [])
    .map((b: Block) => {
      if (b.type === "section" && b.fields) return b.fields.map((f) => f.text).join(" | ");
      if (b.type === "section" || b.type === "header") return b.text!.text;
      if (b.type === "context") return b.elements.map((e) => ("text" in e ? e.text : "")).join(" ");
      if (b.type === "actions")
        return buttonsIn(b.elements)
          .map((e) => `[${e.text.text}]`)
          .join(" ");
      return "---";
    })
    .join("\n");
};

/** actions ブロックの要素のうち、ボタンだけ。 */
const buttonsIn = (elements: { type: string }[]): Button[] => {
  return elements.filter((e): e is Button => e.type === "button");
};

const buttonsOf = (message: Message): Button[] => {
  return (message.blocks ?? []).flatMap((b) => (b.type === "actions" ? buttonsIn(b.elements) : []));
};

const fiveDayRecords = () =>
  records({
    game: game({ currentDay: 5, weather: weatherOf({ 5: { water: 3, hurricane: false } }) }),
    players: [
      player("U1", "A"),
      player("U2", "B", { bittenDays: [4] }),
      player("U3", "C", { bittenDays: [3] }),
      player("U4", "X", { status: "eliminated", eliminatedDay: 3 }),
      player("U5", "Y", { status: "eliminated", eliminatedDay: 2 }),
    ],
    actions: [action("U1", 1, { foodDelta: 1 }), action("U2", 2, { kind: "wood", foodDelta: 0, woodDelta: 13 })],
    consumptions: [
      { day: 1, survivors: 5 },
      { day: 2, survivors: 5 },
    ],
  });

describe("朝の投稿", () => {
  it("5日目、大雨、在庫、病気の人、脱落者あり", () => {
    const message = morningMessage(morningView(fiveDayRecords(), 5, true));
    expect(textOf(message)).toMatchSnapshot();
  });

  it("病気の印は、前の日に咬まれた人にだけ付く", () => {
    const view = morningView(fiveDayRecords(), 5, true);
    expect(view.alive).toEqual([
      { name: "A", sick: false },
      { name: "B", sick: true },
      { name: "C", sick: false },
    ]);
  });

  it.each([
    [{ water: 0, hurricane: false }, "快晴 ─ 水汲みでは水が得られない"],
    [{ water: 1, hurricane: false }, "💧+1"],
    [{ water: 2, hurricane: false }, "💧+2"],
    [{ water: 3, hurricane: false }, "💧+3"],
    [{ water: 2, hurricane: true }, "嵐が来る！"],
  ] as const)("天気ごとの表示 %o", (w, expected) => {
    const r = records({ game: game({ weather: weatherOf({ 1: w }) }) });
    expect(textOf(morningMessage(morningView(r, 1, true)))).toContain(expected);
  });

  it("すべてのボタンの value に、ゲームの ID と日が入っている", () => {
    const buttons = buttonsOf(morningMessage(morningView(fiveDayRecords(), 5, true)));
    expect(buttons).toHaveLength(3);
    for (const b of buttons) expect(decodeDayRef(b.value)).toEqual({ gameId: 3, day: 5 });
  });

  it("その日のアクションで増えた分は、今の数と朝の数を分けて出す", () => {
    const r = records({
      game: game({ currentDay: 2 }),
      players: [player("U1", "A"), player("U2", "B", { joinedDay: 2 })],
      actions: [action("U1", 2, { foodDelta: 3 })],
    });
    // 朝は1人分の持ち込み（食料2、水2）、今は2人分（食料4、水4）と釣りの 3
    const text = textOf(morningMessage(morningView(r, 2, true)));
    expect(text).toContain("🐟 食料 *×7* （朝から+5）");
    expect(text).toContain("💧 水 *×4* （朝から+2）");
    expect(text).toContain("👥 生存者 *2*");
  });

  it("いかだは、次の席までの進みと、朝から増えた木材を1つの括弧にまとめる", () => {
    const r = records({
      game: game({ currentDay: 2 }),
      players: [player("U1", "A")],
      actions: [
        action("U1", 1, { kind: "wood", foodDelta: 0, woodDelta: 4 }),
        action("U1", 2, { kind: "wood", foodDelta: 0, woodDelta: 5 }),
      ],
    });
    expect(textOf(morningMessage(morningView(r, 2, true)))).toContain("🛶 いかだの席 *1* （🪵 3/6、朝から+5本）");
  });

  it("その日の代行は在庫に含めない（前の日までの代行は含める）", () => {
    const r = records({
      game: game({ currentDay: 2 }),
      players: [player("U1", "A"), player("U2", "B")],
      actions: [
        action("U2", 1, { isAuto: true, foodDelta: 3 }),
        action("U1", 2, { foodDelta: 1 }),
        action("U2", 2, { isAuto: true, foodDelta: 2 }),
      ],
    });
    // 持ち込みの食料4、1日目の代行の 3、2日目の U1 の 1。2日目の代行の 2 は含めない
    expect(textOf(morningMessage(morningView(r, 2, false)))).toContain("🐟 食料 *×8* （朝から+1）");
  });

  it("朝から変わっていない数には、朝の数を添えない", () => {
    const text = textOf(morningMessage(morningView(fiveDayRecords(), 5, true)));
    expect(text).not.toContain("朝から");
  });

  it("夕方の消費に足りない分を出す", () => {
    const text = textOf(morningMessage(morningView(fiveDayRecords(), 5, true)));
    expect(text).toContain("*夕方の消費:* 🐟-3・💧-3　⚠️ 足りない（🐟あと 2、💧あと 3）");
    expect(text).toContain("*脱出に必要:* 🛶 いかだの席 3・🐟×6・💧×6");
  });

  it("嵐の日は、消費の代わりに乗れる人数を出す", () => {
    const r = records({
      game: game({ weather: weatherOf({ 1: { water: 2, hurricane: true } }) }),
      players: [player("U1", "A"), player("U2", "B")],
      actions: [action("U1", 1, { kind: "wood", foodDelta: 0, woodDelta: 6 })],
    });
    const text = textOf(morningMessage(morningView(r, 1, true)));
    expect(text).toContain("*夕方の出航:* 乗れるのは 1 / 2人　⚠️ 1人が乗れない");
    expect(text).not.toContain("夕方の消費");
  });

  it("まだ誰もいない日は、在庫と見通しを出さない", () => {
    const text = textOf(morningMessage(morningView(records(), 1, true)));
    expect(text).toContain("まだ誰も島に流れ着いていない");
    expect(text).not.toContain("夕方の");
  });

  it.each([0, 1, 2, 3] as const)("水汲みのボタンに確認が付くのは、水が得られない日だけ（水%i）", (water) => {
    const r = records({ game: game({ weather: weatherOf({ 1: { water, hurricane: false } }) }) });
    const confirmed = buttonsOf(morningMessage(morningView(r, 1, true))).filter((b) => b.confirm);
    expect(confirmed.map((b) => b.action_id)).toEqual(water === 0 ? ["action_water"] : []);
  });

  it("アクション済みの人数を出す。病気の人は分母に入れず、前の日のアクションは数えない", () => {
    const r = fiveDayRecords();
    // 生存者は A、B（病気）、C。A だけが今日アクションした
    r.actions = [...r.actions, action("U3", 4), action("U1", 5)];
    expect(textOf(morningMessage(morningView(r, 5, true)))).toContain("アクション済み 1 / 2人");
  });

  it("まだ誰もいない日は、アクション済みの人数を出さない", () => {
    expect(textOf(morningMessage(morningView(records(), 1, true)))).not.toContain("アクション済み");
  });

  it("受付終了の形にはボタンがない", () => {
    expect(buttonsOf(morningMessage(morningView(fiveDayRecords(), 5, false)))).toHaveLength(0);
  });
});

describe("夕方の投稿", () => {
  const base = () =>
    records({
      game: game({ currentDay: 2 }),
      players: [player("U1", "A"), player("U2", "B"), player("U3", "C", { bittenDays: [2] })],
      actions: [
        action("U1", 1, { foodDelta: 2 }),
        action("U2", 2, { isAuto: true, kind: "water", foodDelta: 0, waterDelta: 2 }),
        action("U3", 2, { kind: "wood", bitten: true, woodExtra: 2, foodDelta: 0, woodDelta: 1 }),
      ],
      consumptions: [{ day: 1, survivors: 3 }],
    });

  it("不足なし", () => {
    const r = { ...base(), consumptions: [...base().consumptions, { day: 2, survivors: 3 }] };
    const message = eveningMessage(eveningView(r, dayRow(2, { phase: "closed" }), []));
    expect(textOf(message)).toMatchSnapshot();
    expect(buttonsOf(message)).toHaveLength(0);
  });

  it("不足の投票: 投票ボタンと「投票済み k / m人」がある", () => {
    const view = eveningView(base(), dayRow(2, { phase: "vote", voteKind: "shortage", eliminateCount: 1 }), [
      { voterId: "U1", targetId: "U2" },
      // その日に咬まれた人の票は数えない
      { voterId: "U3", targetId: "U2" },
    ]);
    const message = eveningMessage(view);
    expect(textOf(message)).toMatchSnapshot();
    expect(textOf(message)).toContain("投票済み 1 / 2人");
    const [vote] = buttonsOf(message);
    expect(decodeDayRef(vote?.value)).toEqual({ gameId: 3, day: 2 });
  });

  it("嵐の投票", () => {
    const message = eveningMessage(eveningView(base(), dayRow(2, { phase: "vote", voteKind: "hurricane", eliminateCount: 2 }), []));
    expect(textOf(message)).toMatchSnapshot();
    expect(textOf(message)).toContain("1人だけ。 *2人が犠牲になる。*");
  });

  it.each([
    ["waiting", { currentDay: 1 }, 1, "今日は誰も流れ着かなかった。次の営業日の朝を待とう。"],
    ["no_players", { status: "finished", outcome: "no_players", currentDay: 6 }, 6, "6日目まで、誰も島に流れ着かなかった。"],
  ] as const)("参加者がいない日の夕方: %s", (type, state, day, expected) => {
    const view = eveningView(records({ game: game(state) }), dayRow(day, { phase: "closed" }), []);
    expect(view.result.type).toBe(type);
    expect(textOf(eveningMessage(view))).toContain(expected);
  });

  it.each([
    ["all_dead", 9, "💀 水が尽きた… 参加者は全滅した。"],
    ["hurricane_lost", 2, "⛈ 嵐が来た！ いかだに乗れる人がいない… 全員の敗北。"],
  ] as const)("全員が脱落した日の夕方: %s", (outcome, hurricaneDay, expected) => {
    const r = records({
      game: game({ status: "finished", outcome, currentDay: 2, weather: weatherOf({}, hurricaneDay) }),
      players: ["A", "B"].map((name) => player(name, name, { status: "eliminated", eliminatedDay: 2 })),
      actions: [action("A", 1, { foodDelta: 3 }), action("B", 1, { kind: "water", foodDelta: 0, waterDelta: -2 })],
      consumptions: [{ day: 1, survivors: 2 }],
    });
    const message = eveningMessage(eveningView(r, dayRow(2, { phase: "closed" }), []));
    // 食料は 4 + 3 - 2、水は 4 - 2 - 2
    expect(textOf(message)).toContain("*夕方の在庫:* 🐟×5   💧×0");
    expect(textOf(message)).toContain(expected);
    expect(buttonsOf(message)).toHaveLength(0);
  });

  it("投票を締め切った後には、投票ボタンがない", () => {
    const message = eveningMessage(eveningView(base(), dayRow(2, { phase: "closed", voteKind: "shortage", eliminateCount: 1 }), []));
    expect(buttonsOf(message)).toHaveLength(0);
    expect(textOf(message)).toContain("投票締め切り");
  });
});

describe("結果の投稿", () => {
  it("投票の結果: 得票の多い順、脱落者に印、同票の抽選を書く", () => {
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

  it("投票の結果: 誰も投票しなかった", () => {
    const r = records({ players: [player("U1", "A"), player("U2", "B", { status: "eliminated", eliminatedDay: 2 })] });
    const view = voteResultView(r, dayRow(2, { voteKind: "shortage", eliminateCount: 1 }), []);
    expect(textOf(voteResultMessage(view))).toContain("誰も投票しなかった");
  });

  it.each(["escaped", "all_dead", "hurricane_lost", "no_players"] as const)("ゲームの結果: %s", (outcome) => {
    const r = records({
      game: game({ status: "finished", outcome, currentDay: 9 }),
      players:
        outcome === "no_players"
          ? []
          : [
              player("U1", "A", {
                status: outcome === "escaped" ? "escaped" : "eliminated",
                eliminatedDay: outcome === "escaped" ? null : 9,
              }),
              player("U2", "B", { status: "eliminated", eliminatedDay: 4 }),
            ],
      actions: [action("U1", 1, { kind: "wood", foodDelta: 0, woodDelta: 7 })],
    });
    expect(textOf(gameResultMessage(gameResultView(r), HOME_URL))).toMatchSnapshot();
  });
});

describe("スレッドの書き込み", () => {
  it("嵐の日に咬まれたときは「次の営業日の夕方まで動けない」を出さない", () => {
    expect(woodText("A", 2, 1, true, true)).toContain("次の営業日の夕方まで動けない");
    expect(woodText("A", 2, 1, true, false)).not.toContain("次の営業日の夕方まで動けない");
  });

  it("快晴で水が得られなかったときも、誰が水汲みに行ったかを書く", () => {
    expect(waterText("A", 0)).toBe("🪣 Aさんが水汲みに行った… 快晴で水は得られなかった");
  });
});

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
