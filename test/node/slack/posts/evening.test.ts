import { decodeDayRef } from "@/slack/ids";
import { eveningMessage, eveningView } from "@/slack/posts/evening";
import { weatherOf } from "@test/helpers/weather";
import { buttonsOf, textOf } from "@test/node/helpers/message";
import { action, dayRow, game, player, records } from "@test/node/helpers/records";
import { describe, expect, it } from "vitest";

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

  /** 3日目の夕方。3人が2日分を消費し終え、在庫は、持ち込みの後に集めた food と water だけになっている。 */
  const thirdDay = (food: number, water: number) =>
    records({
      game: game({ currentDay: 3 }),
      players: [player("U1", "A"), player("U2", "B"), player("U3", "C", { bittenDays: [3] })],
      actions: [
        action("U1", 1, { foodDelta: food }),
        action("U2", 3, { isAuto: true, kind: "water", foodDelta: 0, waterDelta: water }),
        action("U3", 3, { kind: "wood", bitten: true, woodExtra: 2, foodDelta: 0, woodDelta: 1 }),
      ],
      consumptions: [1, 2].map((day) => ({ day, survivors: 3 })),
    });

  it("不足なし", () => {
    const r = { ...base(), consumptions: [...base().consumptions, { day: 2, survivors: 3 }] };
    const message = eveningMessage(eveningView(r, dayRow(2, { phase: "closed" }), []));
    expect(textOf(message)).toMatchSnapshot();
    expect(buttonsOf(message)).toHaveLength(0);
  });

  it("消費した後に脱出の条件を満たした日は、消費に続けて脱出を書く", () => {
    const r = { ...base(), consumptions: [...base().consumptions, { day: 2, survivors: 3 }] };
    r.game = { ...r.game, status: "finished", outcome: "escaped" };
    const text = textOf(eveningMessage(eveningView(r, dayRow(2, { phase: "closed" }), [])));
    expect(text).toContain("3人分を消費した");
    expect(text).toContain("全員で島を脱出する！");
  });

  it("不足の投票: 投票ボタンと「投票済み k / m人」がある", () => {
    const view = eveningView(thirdDay(3, 2), dayRow(3, { phase: "vote", voteKind: "shortage", eliminateCount: 1 }), [
      { voterId: "U1", targetId: "U2" },
      // その日に咬まれた人の票は数えない
      { voterId: "U3", targetId: "U2" },
    ]);
    const message = eveningMessage(view);
    expect(textOf(message)).toMatchSnapshot();
    expect(textOf(message)).toContain("投票済み 1 / 2人");
    const [vote] = buttonsOf(message);
    expect(decodeDayRef(vote?.value)).toEqual({ gameId: 3, day: 3 });
  });

  it.each([
    [2, 3, "食料"],
    [3, 2, "水"],
    [2, 2, "水と食料"],
  ])("不足の投票: 3人で食料が%i、水が%iなら「%sが足りない」と書く", (food, water, name) => {
    const day = dayRow(3, { phase: "vote", voteKind: "shortage", eliminateCount: 1 });
    expect(textOf(eveningMessage(eveningView(thirdDay(food, water), day, [])))).toContain(`⚠️ ${name}が足りない！ *1人が犠牲になる。*`);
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
    const message = eveningMessage(
      eveningView(thirdDay(3, 2), dayRow(3, { phase: "closed", voteKind: "shortage", eliminateCount: 1 }), []),
    );
    expect(buttonsOf(message)).toHaveLength(0);
    expect(textOf(message)).toContain("投票締め切り");
  });
});
