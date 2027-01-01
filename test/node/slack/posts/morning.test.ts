import { decodeDayRef } from "@/slack/ids";
import { morningMessage, morningView } from "@/slack/posts/morning";
import { weatherOf } from "@test/helpers/weather";
import { buttonsOf, textOf } from "@test/node/helpers/message";
import { action, game, player, records } from "@test/node/helpers/records";
import { describe, expect, it } from "vitest";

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
