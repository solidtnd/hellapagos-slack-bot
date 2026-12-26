import type { Repository } from "@/db/repository";
import { runEvening } from "@/jobs/evening";
import { runMorning } from "@/jobs/morning";
import { runOnce } from "@/jobs/run";
import { weatherOf } from "@test/helpers/weather";
import { gameOf, newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { makeDeps, rngOf } from "@test/workers/helpers/deps";
import { act, idle } from "@test/workers/helpers/game";
import { RecordingSlack } from "@test/workers/helpers/slack";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

describe("朝の処理", () => {
  it("アクティブなゲームがない平日の朝: ゲームと1日目が作られ、朝の投稿が1回される", async () => {
    const deps = makeDeps("2026-12-14", 9);
    await runMorning(deps);
    const game = await deps.repo.getActiveGame();
    expect(game?.currentDay).toBe(1);
    expect(game?.startedOn).toBe("2026-12-14");
    const day = await deps.repo.getDay(game!.id, 1);
    expect(day).toMatchObject({ date: "2026-12-14", phase: "action", morningTs: deps.slack.posts[0]!.ts });
    expect(deps.slack.channelTexts()).toEqual([`🏝 ヘルパゴス 第${game!.id}ゲーム ─ 1日目の朝`]);
  });

  it.each(["2026-12-19", "2027-01-11", "2026-12-30"])("休業日（%s）の朝と夕方: 何も書かず、何も投稿しない", async (date) => {
    const morning = makeDeps(date, 9);
    expect(await runMorning(morning)).toEqual({ date, holiday: true });
    const evening = makeDeps(date, 17);
    expect(await runEvening(evening)).toEqual({ date, holiday: true });
    expect(await morning.repo.getActiveGame()).toBeNull();
    expect(morning.slack.posts).toHaveLength(0);
    expect(evening.slack.posts).toHaveLength(0);
  });

  it("同じ朝に2回実行しても、日は1つだけで、投稿も1回", async () => {
    const slack = new RecordingSlack();
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    expect(slack.channelTexts()).toHaveLength(1);
  });

  it("不足の投票: 翌朝、脱落者が決まり、残った人数で消費し、次の日が作られる。夕方の投稿から投票ボタンが外れる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    // 持ち込みは1人につき食料2、水2なので、途中で参加した人がいないと、一部の人だけが足りない日は来ない。
    // 1日目: U1、U2 の持ち込み 4 に釣りと水汲みで1ずつ足し、2人分を消費して、食料3、水3。
    // 2日目: U3 が参加して 5 になり、3人分を消費して、食料2、水2。
    // 3日目: 誰も増やさないので、食料2、水2 < 3人。
    const gameId = await seedGame(
      repo,
      "2026-12-14",
      weatherOf({ 1: { water: 1, hurricane: false }, 2: { water: 0, hurricane: false }, 3: { water: 0, hurricane: false } }),
    );
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "fish", foodDelta: 1, waterDelta: 0, woodDelta: 0 });
    await act(repo, gameId, 1, "U2", { kind: "water", foodDelta: 0, waterDelta: 1, woodDelta: 0 });
    await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    for (const u of ["U1", "U2", "U3"]) await act(repo, gameId, 2, u, idle);
    await runEvening(makeDeps("2026-12-15", 17, undefined, slack));
    await runMorning(makeDeps("2026-12-16", 9, undefined, slack));
    for (const u of ["U1", "U2", "U3"]) await act(repo, gameId, 3, u, idle);
    await runEvening(makeDeps("2026-12-16", 17, undefined, slack));

    expect(await repo.getDay(gameId, 3)).toMatchObject({ phase: "vote", voteKind: "shortage", eliminateCount: 1 });
    const evening = slack.posts.at(-1)!;
    expect(evening.blocks?.some((b) => b.type === "actions")).toBe(true);

    await repo.upsertVote(gameId, 3, "U1", "U2", "t");
    await repo.upsertVote(gameId, 3, "U3", "U2", "t");
    await runMorning(makeDeps("2026-12-17", 9, undefined, slack));

    expect((await repo.getPlayer(gameId, "U2"))?.status).toBe("eliminated");
    expect((await repo.getPlayer(gameId, "U2"))?.eliminatedDay).toBe(3);
    const records = await repo.loadRecords(gameId);
    expect(records.consumptions).toEqual([
      { day: 1, survivors: 2 },
      { day: 2, survivors: 3 },
      { day: 3, survivors: 2 },
    ]);
    expect(await repo.getDay(gameId, 4)).toMatchObject({ date: "2026-12-17", phase: "action" });
    expect(slack.channelTexts().slice(-2)).toEqual([
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 3日目の投票の結果`,
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 4日目の朝`,
    ]);

    // 集計後に、夕方の投稿が投票ボタンのない形に書き換えられる
    const updated = slack.updates.find((u) => u.ts === evening.ts);
    expect(updated?.blocks?.some((b) => b.type === "actions")).toBe(false);
  });

  it("嵐の投票: 翌朝、残った人が脱出し、投票の結果、ゲームの結果の順に投稿される。新しいゲームはその朝には始まらない", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    // 1日目に嵐。木材6で1席、食料と水は十分 → K = 1、3人なので2人を投票で脱落させる
    const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", idle);
    await act(repo, gameId, 1, "U3", idle);
    await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
    expect(await repo.getDay(gameId, 1)).toMatchObject({ phase: "vote", voteKind: "hurricane", eliminateCount: 2 });

    await repo.upsertVote(gameId, 1, "U1", "U2", "t");
    await repo.upsertVote(gameId, 1, "U2", "U3", "t");
    await repo.upsertVote(gameId, 1, "U3", "U2", "t");
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));

    const game = await gameOf(repo, gameId);
    expect(game).toMatchObject({ status: "finished", outcome: "escaped", endedOn: "2026-12-15" });
    expect((await repo.getPlayer(gameId, "U1"))?.status).toBe("escaped");
    expect((await repo.getPlayer(gameId, "U2"))?.status).toBe("eliminated");
    expect((await repo.getPlayer(gameId, "U3"))?.status).toBe("eliminated");
    expect(slack.channelTexts().slice(-2)).toEqual([
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 1日目の投票の結果`,
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 終了`,
    ]);
    expect(await repo.getActiveGame()).toBeNull();

    // 朝の集計でゲームが終わった日に、朝の処理をもう一度実行しても、新しいゲームは始まらない
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect(await repo.getActiveGame()).toBeNull();
    // 翌営業日に次のゲームが始まる
    await runMorning(makeDeps("2026-12-16", 9, undefined, slack));
    expect((await repo.getActiveGame())?.id).toBe(gameId + 1);
  });

  it("同時に走ったもう1つの朝の処理が、集計の後に 'closed' を読んで次の日へ進めようとしても、済んでいるとみなされ何も変わらない", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", idle);
    await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", currentDay: 1 });

    // 集計の前にゲームを読み、集計の後に 1日目（closed）を読んだ処理が書こうとする batch
    const stale = makeDeps("2026-12-15", 9, undefined, slack);
    await runOnce(stale, [repo.insertJobRun(gameId, 1, "advance", "t"), ...repo.advanceDay(gameId, 2, "2026-12-15")]);
    expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", currentDay: 1 });
    expect(await repo.getDay(gameId, 2)).toBeNull();
  });

  it("同じ日を2回作ろうとした batch（days の主キーと date の両方に反する）は、済んでいるとみなされる", async () => {
    const repo = newRepo();
    const deps = makeDeps("2026-12-14", 9);
    await runMorning(deps);
    const game = (await repo.getActiveGame())!;
    await expect(
      runOnce(deps, [env.DB.prepare("INSERT INTO days (game_id, day, date, phase) VALUES (?, 1, '2026-12-14', 'action')").bind(game.id)]),
    ).resolves.toBeUndefined();
  });

  describe("投票の集計が途中で止まる、重なる", () => {
    /** 1日目の嵐で投票の日にする。3人のうち U1 だけが乗れる。 */
    const hurricaneVote = async () => {
      const repo = newRepo();
      const slack = new RecordingSlack();
      const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
      await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
      await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
      await act(repo, gameId, 1, "U2", idle);
      await act(repo, gameId, 1, "U3", idle);
      await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
      await repo.upsertVote(gameId, 1, "U1", "U2", "t");
      await repo.upsertVote(gameId, 1, "U2", "U3", "t");
      return { repo, slack, gameId };
    };

    const statuses = async (repo: Repository, gameId: number) => (await repo.getPlayers(gameId)).map((p) => p.status);

    it("tallying のまま止まった後に再実行すると、続きから集計される", async () => {
      const { repo, slack, gameId } = await hurricaneVote();
      await repo.changePhase(gameId, 1, "vote", "tallying");
      await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
      expect(await statuses(repo, gameId)).toEqual(["escaped", "eliminated", "eliminated"]);
      expect(await gameOf(repo, gameId)).toMatchObject({ status: "finished", outcome: "escaped" });
    });

    it("同時に2回実行されても、脱落と消費は1回分だけで、新しいゲームは始まらない", async () => {
      const { repo, slack, gameId } = await hurricaneVote();
      // U2 に2票。残る1枠は得票0の U1 と U3 の抽選になり、2つの処理は乱数が違うので別の人を選ぶ
      await repo.upsertVote(gameId, 1, "U2", "U2", "t");
      const run = (roll: number) => runMorning(makeDeps("2026-12-15", 9, rngOf([roll]), slack));
      await Promise.all([run(0), run(1)]);
      expect((await statuses(repo, gameId)).filter((s) => s === "eliminated")).toHaveLength(2);
      expect((await repo.loadRecords(gameId)).consumptions).toEqual([{ day: 1, survivors: 1 }]);
      expect(await repo.getActiveGame()).toBeNull();
    });
  });

  it("ゲームのない朝に同時に2回実行されても、ゲームは1つだけ始まる", async () => {
    const slack = new RecordingSlack();
    const run = () => runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await Promise.all([run(), run()]);
    const { results } = await env.DB.prepare("SELECT status, current_day FROM games").all();
    expect(results).toEqual([{ status: "active", current_day: 1 }]);
  });

  it("夕方の処理が1日実行されなかった場合: 翌営業日の朝は新しい日を作らず、その日の夕方に前の日の分が処理される", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, "2026-12-14");
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1");
    // 12/14 の夕方は実行されない
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect((await repo.getActiveGame())?.currentDay).toBe(1);
    expect(await repo.getDayByDate("2026-12-15")).toBeNull();

    await runEvening(makeDeps("2026-12-15", 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");
    await runMorning(makeDeps("2026-12-16", 9, undefined, slack));
    expect(await repo.getDay(gameId, 2)).toMatchObject({ date: "2026-12-16", phase: "action" });
  });

  it("夕方の投稿のない投票は、朝に集計せず、夕方の投稿だけを試みる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", idle);
    slack.fail = (m) => m.text.includes("夕方");
    await expect(runEvening(makeDeps("2026-12-14", 17, undefined, slack))).rejects.toThrow();
    expect((await repo.getDay(gameId, 1))?.phase).toBe("vote");
    expect((await repo.getDay(gameId, 1))?.eveningTs).toBeNull();

    slack.fail = () => false;
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("vote");
    expect(slack.channelTexts().at(-1)).toBe(`🏝 ヘルパゴス 第${gameId}ゲーム ─ 1日目の夕方`);

    // 二重実行: 夕方の投稿は出たばかりで、まだ誰も投票できていない
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("vote");

    await runMorning(makeDeps("2026-12-16", 9, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");
  });

  it("投票のない日の夕方の投稿に失敗した翌朝: 前の日の夕方の投稿、次の日の朝の投稿の順に出る", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, "2026-12-14");
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1");
    slack.fail = (m) => m.text.includes("夕方");
    await expect(runEvening(makeDeps("2026-12-14", 17, undefined, slack))).rejects.toThrow();
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");

    slack.fail = () => false;
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect(slack.channelTexts().slice(-2)).toEqual([
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 1日目の夕方`,
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 2日目の朝`,
    ]);
  });

  it("朝の集計でゲームが終わり、結果を投稿する前に止まった場合: 同じ朝の再実行で、新しいゲームは作られず、ゲームの結果が投稿される", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", idle);
    await runEvening(makeDeps("2026-12-14", 17, undefined, slack));

    slack.fail = (m) => m.text.endsWith("終了");
    await expect(runMorning(makeDeps("2026-12-15", 9, rngOf([0]), slack))).rejects.toThrow();
    expect((await gameOf(repo, gameId))?.status).toBe("finished");

    slack.fail = () => false;
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect(await repo.getActiveGame()).toBeNull();
    expect(slack.channelTexts().at(-1)).toBe(`🏝 ヘルパゴス 第${gameId}ゲーム ─ 終了`);
    expect(slack.channelTexts().filter((t) => t.includes("投票の結果"))).toHaveLength(1);
  });

  it("夕方にゲームが終わり、結果を投稿する前に止まった場合: 翌朝は新しいゲームを作り、前のゲームの結果を投稿してから、新しいゲームの朝の投稿をする", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    // 1人、木材6、食料2、水2 → 1日目の夕方に脱出
    const gameId = await seedGame(repo, "2026-12-14");
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    slack.fail = (m) => m.text.endsWith("終了");
    await expect(runEvening(makeDeps("2026-12-14", 17, undefined, slack))).rejects.toThrow();
    expect((await gameOf(repo, gameId))?.outcome).toBe("escaped");

    slack.fail = () => false;
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    const next = await repo.getActiveGame();
    expect(next?.id).toBe(gameId + 1);
    expect(slack.channelTexts().slice(-2)).toEqual([
      `🏝 ヘルパゴス 第${gameId}ゲーム ─ 終了`,
      `🏝 ヘルパゴス 第${next!.id}ゲーム ─ 1日目の朝`,
    ]);
  });
});
