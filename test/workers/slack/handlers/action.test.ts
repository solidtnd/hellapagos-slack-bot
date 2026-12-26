import type { Repository } from "@/db/repository";
import { runEvening } from "@/jobs/evening";
import { runMorning } from "@/jobs/morning";
import { handleActionButton, handleWoodSubmit } from "@/slack/handlers/action";
import { EPHEMERAL } from "@/slack/handlers/reply";
import { ACTION_IDS, encodeDayRef } from "@/slack/ids";
import { newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { makeDeps, rngOf } from "@test/workers/helpers/deps";
import { act, DATES } from "@test/workers/helpers/game";
import { RecordingSlack } from "@test/workers/helpers/slack";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

/** ゲームを作って1日目の朝の投稿までを済ませる。 */
const startGame = async (slack = new RecordingSlack()) => {
  const repo = newRepo();
  const gameId = await seedGame(repo, DATES[0]);
  await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
  return { repo, slack, gameId };
};

const press = (gameId: number, day: number, kind: "fish" | "water" | "wood", userId = "U1") => {
  return { userId, actionId: ACTION_IDS[kind], value: encodeDayRef({ gameId, day }), triggerId: `trig-${userId}` };
};

const lastEphemeral = (slack: RecordingSlack, user = "U1") => {
  return slack.ephemerals.filter((e) => e.user === user).at(-1)?.text;
};

describe("アクションボタン", () => {
  it("初めての釣り: 参加者として登録され、持ち込み物資が加わり、スレッドに「流れ着いた」と釣りの結果が書かれる", async () => {
    const { repo, slack, gameId } = await startGame();
    slack.names.set("U1", "Aさん本人");
    // 釣りの乱数 3 → 食料2
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([3]), slack), press(gameId, 1, "fish"));

    const player = await repo.getPlayer(gameId, "U1");
    expect(player).toMatchObject({ displayName: "Aさん本人", joinedDay: 1, status: "alive" });
    const morningTs = (await repo.getDay(gameId, 1))?.morningTs;
    const thread = slack.posts.filter((p) => p.threadTs === morningTs).map((p) => p.text);
    expect(thread).toEqual(["🌊 Aさん本人さんが島に流れ着いた！（🐟+2 💧+2）", "🎣 Aさん本人さんが釣りで 🐟+2"]);
  });

  it("アクションのたびに、朝の投稿を今の在庫で書き換える（ボタンは残す）", async () => {
    const { repo, slack, gameId } = await startGame();
    // 釣りの乱数 3 → 食料2。持ち込み（食料2、水2）と合わせて食料4
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([3]), slack), press(gameId, 1, "fish"));

    const morningTs = (await repo.getDay(gameId, 1))?.morningTs;
    const update = slack.updates.at(-1)!;
    expect(update.ts).toBe(morningTs);
    const texts = JSON.stringify(update.blocks);
    expect(texts).toContain("🐟 食料 *×4* （朝から+4）");
    expect(texts).toContain("💧 水 *×2* （朝から+2）");
    expect(update.blocks?.some((b) => b.type === "actions")).toBe(true);
  });

  it("書き換えの直前に締め切られていたら、ボタンのない形で書き換える", async () => {
    const { repo, slack, gameId } = await startGame();
    // スレッドへの書き込みの間に 17:00 の締め切りが入った、という順を再現する
    const post = slack.postMessage.bind(slack);
    slack.postMessage = async (args) => {
      await repo.changePhase(gameId, 1, "action", "closing");
      return post(args);
    };
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "fish"));
    expect(slack.updates.at(-1)!.blocks?.some((b) => b.type === "actions")).toBe(false);
  });

  it("2人目の参加でも、持ち込む物資は1人目と同じ（食料2、水2）", async () => {
    const { slack, gameId } = await startGame();
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "fish", "U1"));
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "water", "U2"));
    expect(slack.posts.map((p) => p.text)).toContain("🌊 name-U2さんが島に流れ着いた！（🐟+2 💧+2）");
  });

  it("同じ日の2回目のボタン: 本人に「アクション済み」と伝え、在庫は変わらない", async () => {
    const { repo, slack, gameId } = await startGame();
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "fish"));
    await handleActionButton(makeDeps(DATES[0]!, 11, rngOf([5]), slack), press(gameId, 1, "water"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.alreadyActed);
    const records = await repo.loadRecords(gameId);
    expect(records.actions).toHaveLength(1);
  });

  it("アクション済みの人の伐採ボタン: モーダルを開かず、本人に「アクション済み」と伝える", async () => {
    const { slack, gameId } = await startGame();
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "fish"));
    const modals = slack.modals.length;
    await handleActionButton(makeDeps(DATES[0]!, 11, undefined, slack), press(gameId, 1, "wood"));
    expect(slack.modals.length).toBe(modals);
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.alreadyActed);
  });

  it("phase が closing のときのボタン: 本人に「受付終了」と伝え、参加者は登録されない", async () => {
    const { repo, slack, gameId } = await startGame();
    await repo.changePhase(gameId, 1, "action", "closing");
    await handleActionButton(makeDeps(DATES[0]!, 17, rngOf([0]), slack), press(gameId, 1, "fish"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.closed);
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
  });

  it("前の日に咬まれた人のボタン: 本人に「病気」と伝え、伐採のモーダルも開かない", async () => {
    const { repo, slack, gameId } = await startGame();
    // 1日目に伐採で追加3本、乱数0で咬まれる
    await handleActionButton(makeDeps(DATES[0]!, 10, undefined, slack), press(gameId, 1, "wood"));
    await handleWoodSubmit(makeDeps(DATES[0]!, 10, rngOf([0]), slack), {
      userId: "U1",
      privateMetadata: encodeDayRef({ gameId, day: 1 }),
      extra: 3,
    });
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));

    const modals = slack.modals.length;
    await handleActionButton(makeDeps(DATES[1]!, 10, undefined, slack), press(gameId, 2, "wood"));
    await handleActionButton(makeDeps(DATES[1]!, 10, undefined, slack), press(gameId, 2, "fish"));
    expect(slack.modals.length).toBe(modals);
    expect(slack.ephemerals.filter((e) => e.user === "U1").map((e) => e.text)).toEqual([EPHEMERAL.sick, EPHEMERAL.sick]);
    expect((await repo.loadRecords(gameId)).actions.filter((a) => a.day === 2 && a.userId === "U1")).toEqual([]);
  });

  it("前の日に投票で脱落した人のボタン: 本人に「脱落しています」と伝え、アクションは記録されない", async () => {
    const { repo, slack, gameId } = await startGame();
    await act(repo, gameId, 1, "U1", { foodDelta: 5, waterDelta: 5 });
    await act(repo, gameId, 1, "U2", { foodDelta: 5, waterDelta: 5 });
    await runEvening(makeDeps(DATES[0]!, 17, undefined, slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));
    // 1日目の投票で U1 が脱落した状態にする
    await repo.batch([repo.eliminatePlayers(gameId, ["U1"], 1)]);

    await handleActionButton(makeDeps(DATES[1]!, 10, rngOf([0]), slack), press(gameId, 2, "fish"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.eliminated);
    expect((await repo.loadRecords(gameId)).actions.filter((a) => a.day === 2)).toEqual([]);
  });

  it("status が escaped の人のボタン: 本人に「脱出しています」と伝え、アクションは記録されない", async () => {
    // 脱出は全員が同時でゲームも終わるので、ふつうは「この投稿は終了しています」になる。
    // ゲームがアクティブなまま status だけが escaped になっていても、アクションさせない。
    const { repo, slack, gameId } = await startGame();
    await act(repo, gameId, 1, "U1", { foodDelta: 1 });
    await repo.batch([repo.escapeAllAlive(gameId)]);

    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "water"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.escaped);
    expect((await repo.loadRecords(gameId)).actions).toHaveLength(1);
  });

  it.each([6, -1, 1.5])("伐採の追加の本数が範囲外（%s）の送信: 例外にして、参加者もアクションも記録しない", async (extra) => {
    const { repo, slack, gameId } = await startGame();
    const submit = handleWoodSubmit(makeDeps(DATES[0]!, 10, rngOf([5]), slack), {
      userId: "U1",
      privateMetadata: encodeDayRef({ gameId, day: 1 }),
      extra,
    });
    await expect(submit).rejects.toThrow("追加の本数が範囲外");
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
    expect((await repo.loadRecords(gameId)).actions).toEqual([]);
  });

  it("6日目に初めて押した人: 途中参加として登録される", async () => {
    const { repo, slack, gameId } = await startGame();
    await act(repo, gameId, 1, "U9", { foodDelta: 20, waterDelta: 20 });
    for (let i = 0; i < 5; i++) {
      await runEvening(makeDeps(DATES[i]!, 17, undefined, slack));
      await runMorning(makeDeps(DATES[i + 1]!, 9, undefined, slack));
    }
    await handleActionButton(makeDeps(DATES[5]!, 10, undefined, slack), press(gameId, 6, "fish"));
    expect(await repo.getPlayer(gameId, "U1")).toMatchObject({ joinedDay: 6, status: "alive" });
  });

  it("7日目に初めて押した人: 本人に「途中参加の期限切れ」と伝える", async () => {
    const { repo, slack, gameId } = await startGame();
    // 6日分を生き延びられるだけの在庫を持たせる
    await act(repo, gameId, 1, "U9", { foodDelta: 20, waterDelta: 20 });
    for (let i = 0; i < 6; i++) {
      await runEvening(makeDeps(DATES[i]!, 17, rngOf([0, 0, 0, 0]), slack));
      await runMorning(makeDeps(DATES[i + 1]!, 9, undefined, slack));
    }
    expect((await repo.getActiveGame())?.currentDay).toBe(7);
    await handleActionButton(makeDeps(DATES[6]!, 10, undefined, slack), press(gameId, 7, "fish"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.lateJoin);
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
  });

  it("進行中のゲームがないときのボタン: 終わったゲームの投稿なら「この投稿は終了しています」、そうでなければ「ゲームはありません」と伝える", async () => {
    const { repo, slack, gameId } = await startGame();
    await repo.batch([repo.finishGame(gameId, "all_dead", DATES[0]!)]);
    const deps = makeDeps(DATES[0]!, 18, undefined, slack);
    await handleActionButton(deps, press(gameId, 1, "fish"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.stale);
    await handleActionButton(deps, { ...press(gameId, 1, "fish"), value: "" });
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.noGame);
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
  });

  it("前のゲームで脱落した人も、次のゲームには初めての参加として登録される", async () => {
    const { repo, slack, gameId } = await startGame();
    await act(repo, gameId, 1, "U1");
    await repo.batch([repo.eliminateAllAlive(gameId, 1), repo.finishGame(gameId, "all_dead", DATES[0]!)]);
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));
    const next = (await repo.getActiveGame())!;
    await handleActionButton(makeDeps(DATES[1]!, 10, undefined, slack), press(next.id, 1, "fish"));
    expect(await repo.getPlayer(next.id, "U1")).toMatchObject({ joinedDay: 1, status: "alive" });
  });

  it("前の日の投稿のボタン: 本人に「この投稿は終了しています」と伝え、今日のアクションは記録されない", async () => {
    const { repo, slack, gameId } = await startGame();
    await handleActionButton(makeDeps(DATES[0]!, 10, rngOf([0]), slack), press(gameId, 1, "fish", "U2"));
    await runEvening(makeDeps(DATES[0]!, 17, rngOf([0]), slack));
    await runMorning(makeDeps(DATES[1]!, 9, undefined, slack));
    await handleActionButton(makeDeps(DATES[1]!, 10, rngOf([0]), slack), press(gameId, 1, "fish"));
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.stale);
    expect((await repo.loadRecords(gameId)).actions.filter((a) => a.userId === "U1")).toEqual([]);
  });

  it("伐採ボタンでモーダルが開き、送信で咬まれた場合: 木材1、咬まれた日にその日が入り、スレッドに咬まれたことが書かれる", async () => {
    const { repo, slack, gameId } = await startGame();
    await handleActionButton(makeDeps(DATES[0]!, 10, undefined, slack), press(gameId, 1, "wood"));
    expect(slack.modals.at(-1)).toMatchObject({ triggerId: "trig-U1", view: { callback_id: "wood_modal" } });

    await handleWoodSubmit(makeDeps(DATES[0]!, 10, rngOf([1]), slack), {
      userId: "U1",
      privateMetadata: encodeDayRef({ gameId, day: 1 }),
      extra: 2,
    });
    const records = await repo.loadRecords(gameId);
    expect(records.actions[0]).toMatchObject({ kind: "wood", woodExtra: 2, bitten: true, woodDelta: 1 });
    expect((await repo.getPlayer(gameId, "U1"))?.bittenDays).toEqual([1]);
    expect(slack.posts.at(-1)?.text).toBe("🐍 name-U1さんが伐採で追加2本に挑戦… ヘビに咬まれた！ 🪵+1（次の営業日の夕方まで動けない）");
  });

  it("伐採のモーダルを開いている間に締め切られた送信: 本人に「受付終了」と伝え、参加者もアクションも記録しない", async () => {
    const { repo, slack, gameId } = await startGame();
    await handleActionButton(makeDeps(DATES[0]!, 16, undefined, slack), press(gameId, 1, "wood"));
    await repo.changePhase(gameId, 1, "action", "closing");
    await handleWoodSubmit(makeDeps(DATES[0]!, 17, undefined, slack), {
      userId: "U1",
      privateMetadata: encodeDayRef({ gameId, day: 1 }),
      extra: 2,
    });
    expect(lastEphemeral(slack)).toBe(EPHEMERAL.closed);
    expect(await repo.getPlayer(gameId, "U1")).toBeNull();
    expect((await repo.loadRecords(gameId)).actions).toEqual([]);
  });

  describe("確かめてから書き込むまでの間に状況が変わったとき", () => {
    /** 初めての参加では、確かめた後、書き込む前に表示名を取得する。その間に change を起こしてから釣りをする。 */
    const fishDuring = async (change: (repo: Repository, gameId: number) => Promise<unknown>) => {
      const { repo, slack, gameId } = await startGame();
      slack.getUserName = async () => {
        await change(repo, gameId);
        return "A";
      };
      await handleActionButton(makeDeps(DATES[0]!, 16, undefined, slack), press(gameId, 1, "fish"));
      return { slack, records: await repo.loadRecords(gameId) };
    };

    it("締め切られたら、本人に「受付終了」と伝え、何も記録せず、スレッドにも書かない", async () => {
      const { slack, records } = await fishDuring((repo, gameId) => repo.changePhase(gameId, 1, "action", "closing"));
      expect(lastEphemeral(slack)).toBe(EPHEMERAL.closed);
      expect(records.players).toEqual([]);
      expect(records.actions).toEqual([]);
      expect(slack.posts.filter((p) => p.threadTs)).toEqual([]);
    });

    it("同じ人のアクションが先に記録されたら、本人に「アクション済み」と伝え、先の記録だけが残る", async () => {
      const { slack, records } = await fishDuring((repo, gameId) => act(repo, gameId, 1, "U1", { foodDelta: 3 }));
      expect(lastEphemeral(slack)).toBe(EPHEMERAL.alreadyActed);
      expect(records.actions.map((a) => a.foodDelta)).toEqual([3]);
      expect(slack.posts.filter((p) => p.threadTs)).toEqual([]);
    });
  });
});
