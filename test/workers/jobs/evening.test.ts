import { runEvening } from "@/jobs/evening";
import { runMorning } from "@/jobs/morning";
import { HOME_URL } from "@test/helpers/home-url";
import { weatherOf } from "@test/helpers/weather";
import { gameOf, newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { makeDeps, rngOf } from "@test/workers/helpers/deps";
import { act, DATES, idle } from "@test/workers/helpers/game";
import { RecordingSlack } from "@test/workers/helpers/slack";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

/** ここから先の D1 の呼び出し（batch は1回）を数え、呼ぶと回数を返す。 */
const countD1Calls = () => {
  const statement = Object.getPrototypeOf(env.DB.prepare("SELECT 1")) as D1PreparedStatement;
  const spies = [vi.spyOn(env.DB, "batch"), vi.spyOn(statement, "first"), vi.spyOn(statement, "all"), vi.spyOn(statement, "run")];
  return () => spies.reduce((total, s) => total + s.mock.calls.length, 0);
};

describe("夕方の処理", () => {
  it("不足のない夕方: アクションしていない人（病気の人を除く）が代行され、消費が記録され、phase が closed になる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { foodDelta: 1 });
    await act(repo, gameId, 1, "U2", { kind: "water", foodDelta: 0, waterDelta: 2 });
    await act(repo, gameId, 1, "U3", { kind: "wood", foodDelta: 0, woodDelta: 1, woodExtra: 2, bitten: true });
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));

    // 2日目: U1 だけアクション。U2 は代行される。U3 は前の日に咬まれたので代行の対象外。
    await act(repo, gameId, 2, "U1", { foodDelta: 2 });
    // 代行: chooseAutoAction は 0 → 釣り、fish は 0 → 食料1
    await runEvening(makeDeps(DATES[1]!, 17, rngOf([0, 0]), slack));

    const records = await repo.loadRecords(gameId);
    const day2 = records.actions.filter((a) => a.day === 2);
    expect(day2.map((a) => [a.userId, a.isAuto, a.kind, a.foodDelta])).toEqual([
      ["U1", false, "fish", 2],
      ["U2", true, "fish", 1],
    ]);
    expect(records.consumptions).toEqual([
      { day: 1, survivors: 3 },
      { day: 2, survivors: 3 },
    ]);
    expect((await repo.getDay(gameId, 2))?.phase).toBe("closed");

    // 朝の投稿は受付終了の形に書き換えられ、夕方の投稿がされる
    const morning = await repo.getDay(gameId, 2);
    const update = slack.updates.find((u) => u.ts === morning?.morningTs);
    expect(update?.blocks?.some((b) => b.type === "actions")).toBe(false);
    expect(slack.channelTexts().at(-1)).toBe(`🏝 ヘルパゴス 第${gameId}ゲーム ─ 2日目の夕方`);
  });

  it("代行は1人ずつ、前の人の代行を含めた在庫を見て選ぶ: 不足が埋まった後は等確率に戻る", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    // 3人: 持ち込みは食料6、水6。食料だけを1減らし（記録として）、1日目の消費の後を食料2、水3にする
    await act(repo, gameId, 1, "U1", { ...idle, foodDelta: -1 });
    for (const u of ["U2", "U3"]) await act(repo, gameId, 1, u, idle);
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));

    // 2日目: U1 だけアクション。食料 2 < 3 なので、U2 の選択肢は釣りだけ（乱数 2 でも釣り。fish は 0 → 食料1）。
    // 食料が 3 になって足りたので、U3 は3種類から選ぶ（2 → 伐採）
    await act(repo, gameId, 2, "U1", idle);
    await runEvening(makeDeps(DATES[1]!, 17, rngOf([2, 0, 2]), slack));

    const records = await repo.loadRecords(gameId);
    const autos = records.actions.filter((a) => a.day === 2 && a.isAuto);
    expect(autos.map((a) => [a.userId, a.kind])).toEqual([
      ["U2", "fish"],
      ["U3", "wood"],
    ]);
  });

  it("夕方の脱出: 席数と在庫が足りると、全員が escaped、ゲームは escaped で終わり、結果が投稿される", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    // 2人: 持ち込みは食料4、水4。木材12で2席、釣りで食料7。消費後は食料5、水2で、2人が脱出できる
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 12, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", { kind: "fish", foodDelta: 3 });
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));

    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", outcome: "escaped", endedOn: DATES[0] });
    expect((await repo.getPlayers(gameId)).map((p) => p.status)).toEqual(["escaped", "escaped"]);
    // 朝の投稿の書き換えは、その日の朝の名簿のまま（脱出後の status で「誰もいない」にしない）
    const morning = await repo.getDay(gameId, 1);
    const update = JSON.stringify(slack.updates.find((u) => u.ts === morning?.morningTs));
    expect(update).toContain("U1");
    expect(update).not.toContain("まだ誰も島に流れ着いていない");
    expect(slack.channelTexts().slice(-2)).toEqual([
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 1日目の夕方`,
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 終了`,
    ]);
    expect(JSON.stringify(slack.posts.at(-1)?.blocks)).toContain(`<${HOME_URL}|`);
  });

  it("嵐の日の脱出: 嵐の判定で全員が乗れると、消費して全員が escaped になり、嵐の脱出として投稿される", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, DATES[0], weatherOf({}, 1));
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    // 2人: 木材12で2席。食料と水も2人分以上ある
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 12, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", { kind: "fish", foodDelta: 3 });
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));

    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", outcome: "escaped", endedOn: DATES[0] });
    expect((await repo.getPlayers(gameId)).map((p) => p.status)).toEqual(["escaped", "escaped"]);
    expect((await repo.loadRecords(gameId)).consumptions).toEqual([{ day: 1, survivors: 2 }]);
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");
    const evening = slack.posts.find((p) => p.text === `🏝 ヘルパゴス 第${gameId}ゲーム ─ 1日目の夕方`);
    expect(JSON.stringify(evening)).toContain("嵐が来た！ 2人全員がいかだに乗って出航した。");
    expect(slack.channelTexts().at(-1)).toBe(`🏝 ヘルパゴス 第${gameId}ゲーム ─ 終了`);
  });

  it("嵐で全員敗北: 全員が脱落（その日）になり、ゲームが終わる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, DATES[0], weatherOf({}, 1));
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    await act(repo, gameId, 1, "U1", idle);
    await act(repo, gameId, 1, "U2", idle);
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));

    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", outcome: "hurricane_lost" });
    expect((await repo.getPlayers(gameId)).map((p) => [p.status, p.eliminatedDay])).toEqual([
      ["eliminated", 1],
      ["eliminated", 1],
    ]);
    expect(slack.channelTexts().at(-1)).toBe(`🏝 ヘルパゴス 第${gameId}ゲーム ─ 終了`);
  });

  it("全滅: 食料か水が0なら、全員が脱落になり、ゲームが終わる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    // 1人: 食料2、水2。水を -2 して0にする（記録として）
    await act(repo, gameId, 1, "U1", { kind: "water", foodDelta: 0, waterDelta: -2 });
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", outcome: "all_dead" });
    expect((await repo.getPlayer(gameId, "U1"))?.status).toBe("eliminated");
  });

  it("参加者なし: 1〜5日目の夕方は閉じるだけ。6日目の夕方に参加者なしで終わる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    const gameId = (await repo.getActiveGame())!.id;
    for (let i = 0; i < 5; i++) {
      await runEvening(makeDeps(DATES[i]!, 17, undefined, slack));
      expect((await repo.getDay(gameId, i + 1))?.phase).toBe("closed");
      expect((await gameOf(repo, gameId))?.status).toBe("active");
      await runMorning(makeDeps(DATES[i + 1]!, 9, undefined, slack));
    }
    await runEvening(makeDeps(DATES[5]!, 17, undefined, slack));
    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", outcome: "no_players", currentDay: 6 });
    expect(await repo.loadRecords(gameId).then((r) => r.consumptions)).toEqual([]);
  });

  it("夕方の処理を2回続けて実行しても、代行と消費は1回分だけ。2回目は投稿もしない", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    await act(repo, gameId, 1, "U1");
    await act(repo, gameId, 1, "U2");
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));
    await act(repo, gameId, 2, "U1");

    await runEvening(makeDeps(DATES[1]!, 17, undefined, slack));
    const posts = slack.posts.length;
    await runEvening(makeDeps(DATES[1]!, 17, undefined, slack));
    expect(slack.posts.length).toBe(posts);
    const records = await repo.loadRecords(gameId);
    expect(records.actions.filter((a) => a.isAuto)).toHaveLength(1);
    expect(records.consumptions).toHaveLength(2);
  });

  it("同時に2回実行されても、代行と消費は1回分だけ（job_runs）", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    await act(repo, gameId, 1, "U1");
    await act(repo, gameId, 1, "U2");
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));

    await Promise.all([runEvening(makeDeps(DATES[1]!, 17, undefined, slack)), runEvening(makeDeps(DATES[1]!, 17, undefined, slack))]);
    const records = await repo.loadRecords(gameId);
    expect(records.actions.filter((a) => a.isAuto)).toHaveLength(2);
    expect(records.consumptions).toHaveLength(2);
  });

  it("夕方の処理が closing のまま止まった後に再実行すると、続きから判定される", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    await act(repo, gameId, 1, "U1");
    await repo.changePhase(gameId, 1, "action", "closing");
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");
    expect((await repo.loadRecords(gameId)).consumptions).toEqual([{ day: 1, survivors: 1 }]);
  });

  it("朝の投稿がない日（morning_ts が NULL）: 夕方は判定せず、朝の投稿を試みる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await act(repo, gameId, 1, "U1");
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("action");
    expect(slack.channelTexts()).toEqual([`🏝 ヘルパゴス 第${gameId}ゲーム ─ 1日目の朝`]);
  });

  it("夕方に出し直した朝の投稿は、同じ定時刻にもう一度動いた夕方の処理では判定に使わず、次の夕方に判定する", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.morningTs).not.toBeNull();

    // 二重実行: 朝の投稿は出たばかりで、まだ誰もボタンを押せていない
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("action");

    await act(repo, gameId, 1, "U1");
    await runEvening(makeDeps(DATES[1]!, 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");
  });

  it("30人の夕方でも、1回の処理の D1 の呼び出しは50回未満", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo);
    await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
    for (let i = 0; i < 30; i++) await act(repo, gameId, 1, `U${i}`);
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));

    // 2日目は誰もアクションしない → 30人全員が代行される
    const count = countD1Calls();
    await runEvening(makeDeps(DATES[1]!, 17, undefined, slack));
    // Workers の無料プランでは、1回の起動で外部を呼べるのは50回まで
    expect(count()).toBeGreaterThan(0);
    expect(count()).toBeLessThan(50);
    expect((await repo.loadRecords(gameId)).actions.filter((a) => a.isAuto)).toHaveLength(30);
  });
});
