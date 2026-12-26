import { runEvening } from "@/jobs/evening";
import { runMorning } from "@/jobs/morning";
import { EPHEMERAL } from "@/slack/handlers/reply";
import { handleVoteButton, handleVoteSubmit } from "@/slack/handlers/vote";
import { encodeDayRef } from "@/slack/ids";
import { weatherOf } from "@test/helpers/weather";
import { newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { makeDeps } from "@test/workers/helpers/deps";
import { act, idle } from "@test/workers/helpers/game";
import { RecordingSlack } from "@test/workers/helpers/slack";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

/**
 * 1日目に嵐で投票の日にする。U1 が木材6（1席）、U2〜U4 は何もしない。U4 はその日に咬まれる。
 * 4人: 食料8、水8 → K = min(1, 4, 4) = 1、3人を投票で脱落させる。
 */
const voteDay = async () => {
  const repo = newRepo();
  const slack = new RecordingSlack();
  const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
  await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
  await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
  await act(repo, gameId, 1, "U2", idle);
  await act(repo, gameId, 1, "U3", idle);
  await act(repo, gameId, 1, "U4", { kind: "wood", foodDelta: 0, woodDelta: 0, woodExtra: 3, bitten: true });
  await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
  expect((await repo.getDay(gameId, 1))?.phase).toBe("vote");
  const deps = makeDeps("2026-12-14", 18, undefined, slack);
  const ref = encodeDayRef({ gameId, day: 1 });
  return { repo, slack, gameId, deps, ref };
};

const lastEphemeral = (slack: RecordingSlack, user: string) => {
  return slack.ephemerals.filter((e) => e.user === user).at(-1)?.text;
};

describe("投票", () => {
  it("投票ボタン: 自分も含めた生存者が参加した順に並び、前回の投票先が初期値になる", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    await repo.upsertVote(gameId, 1, "U1", "U3", "t");
    await handleVoteButton(deps, { userId: "U1", value: ref, triggerId: "trig" });
    const view = slack.modals.at(-1)?.view;
    const input = view?.blocks.find((b) => b.type === "input");
    if (input?.type !== "input" || input.element.type !== "static_select") throw new Error("セレクトメニューがない");
    expect(input.element.options?.map((o) => o.value)).toEqual(["U1", "U2", "U3", "U4"]);
    expect(input.element.initial_option?.value).toBe("U3");
  });

  it("その日に咬まれた人は投票できない。脱落者と未登録の人も投票できない", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    await handleVoteButton(deps, { userId: "U4", value: ref, triggerId: "t" });
    expect(lastEphemeral(slack, "U4")).toBe(EPHEMERAL.cannotVoteSick);
    await handleVoteButton(deps, { userId: "U9", value: ref, triggerId: "t" });
    expect(lastEphemeral(slack, "U9")).toBe(EPHEMERAL.cannotVoteUnregistered);
    await repo.batch([repo.eliminatePlayers(gameId, ["U3"], 1)]);
    await handleVoteButton(deps, { userId: "U3", value: ref, triggerId: "t" });
    expect(lastEphemeral(slack, "U3")).toBe(EPHEMERAL.cannotVoteEliminated);
    expect(slack.modals).toHaveLength(0);

    // モーダルを通さずに送信されても保存しない
    await handleVoteSubmit(deps, { userId: "U4", privateMetadata: ref, targetId: "U2" });
    expect(await repo.getVotes(gameId, 1)).toEqual([]);
  });

  it("前の日に咬まれた人は投票できる", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    // 1日目に U2 が咬まれ、2日目の嵐で投票になる
    const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 2));
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", { kind: "wood", foodDelta: 0, woodDelta: 1, woodExtra: 3, bitten: true });
    await act(repo, gameId, 1, "U3", { kind: "fish", foodDelta: 3 });
    await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    await runEvening(makeDeps("2026-12-15", 17, { int: () => 0 }, slack));
    expect((await repo.getDay(gameId, 2))?.phase).toBe("vote");

    const deps = makeDeps("2026-12-15", 18, undefined, slack);
    await handleVoteSubmit(deps, { userId: "U2", privateMetadata: encodeDayRef({ gameId, day: 2 }), targetId: "U3" });
    expect(await repo.getVotes(gameId, 2)).toEqual([{ voterId: "U2", targetId: "U3" }]);
  });

  it("自分にも投票でき、翌朝の集計で数えられる", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    await handleVoteSubmit(deps, { userId: "U1", privateMetadata: ref, targetId: "U1" });
    expect(lastEphemeral(slack, "U1")).toBe(EPHEMERAL.voted("U1"));
    expect(await repo.getVotes(gameId, 1)).toEqual([{ voterId: "U1", targetId: "U1" }]);

    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect((await repo.getPlayer(gameId, "U1"))?.status).toBe("eliminated");
    expect(JSON.stringify(slack.posts)).toContain("❌ U1さん 1票");
  });

  it("脱落者を投票先にした送信は保存されない", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    await repo.batch([repo.eliminatePlayers(gameId, ["U3"], 1)]);
    await handleVoteSubmit(deps, { userId: "U1", privateMetadata: ref, targetId: "U3" });
    expect(lastEphemeral(slack, "U1")).toBe(EPHEMERAL.invalidTarget);
    expect(await repo.getVotes(gameId, 1)).toEqual([]);
  });

  it("投票先の変更: 2回目の送信で上書きされ、「投票済み」の数は増えない", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    const eveningTs = (await repo.getDay(gameId, 1))?.eveningTs;
    await handleVoteSubmit(deps, { userId: "U1", privateMetadata: ref, targetId: "U2" });
    expect(lastEphemeral(slack, "U1")).toBe(EPHEMERAL.voted("U2"));
    await handleVoteSubmit(deps, { userId: "U1", privateMetadata: ref, targetId: "U3" });
    expect(await repo.getVotes(gameId, 1)).toEqual([{ voterId: "U1", targetId: "U3" }]);

    const updates = slack.updates.filter((u) => u.ts === eveningTs);
    const texts = updates.map((u) =>
      u.blocks?.map((b) => (b.type === "context" && b.elements[0] && "text" in b.elements[0] ? b.elements[0].text : "")).join(""),
    );
    // 投票できるのは U1〜U3 の3人（U4 はその日に咬まれた）
    expect(texts.every((t) => t?.includes("投票済み 1 / 3人"))).toBe(true);
    expect(updates).toHaveLength(2);
  });

  it("アクションの受付中の投票ボタン: 「投票の受付中ではない」と伝え、モーダルは開かない", async () => {
    const repo = newRepo();
    const slack = new RecordingSlack();
    const gameId = await seedGame(repo, "2026-12-14");
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    await act(repo, gameId, 1, "U1", idle);

    const deps = makeDeps("2026-12-14", 10, undefined, slack);
    await handleVoteButton(deps, { userId: "U1", value: encodeDayRef({ gameId, day: 1 }), triggerId: "trig" });
    expect(lastEphemeral(slack, "U1")).toBe(EPHEMERAL.notVoting);
    expect(slack.modals).toEqual([]);
  });

  it("翌朝の集計の後に、前の日の投票ボタンを押す: 「この投稿は終了しています」と伝え、票は保存しない", async () => {
    const { repo, slack, gameId, ref } = await voteDay();
    await handleVoteSubmit(makeDeps("2026-12-14", 18, undefined, slack), { userId: "U1", privateMetadata: ref, targetId: "U2" });
    await runMorning(makeDeps("2026-12-15", 9, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("closed");

    const deps = makeDeps("2026-12-15", 10, undefined, slack);
    await handleVoteButton(deps, { userId: "U2", value: ref, triggerId: "trig" });
    await handleVoteSubmit(deps, { userId: "U2", privateMetadata: ref, targetId: "U1" });
    expect(slack.ephemerals.filter((e) => e.user === "U2").map((e) => e.text)).toEqual([EPHEMERAL.stale, EPHEMERAL.stale]);
    expect(slack.modals).toEqual([]);
    expect(await repo.getVotes(gameId, 1)).toEqual([{ voterId: "U1", targetId: "U2" }]);
  });

  it("phase が tallying になった後の送信: 保存されず、「締め切られました」と伝える", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    await repo.changePhase(gameId, 1, "vote", "tallying");
    await handleVoteSubmit(deps, { userId: "U1", privateMetadata: ref, targetId: "U2" });
    expect(lastEphemeral(slack, "U1")).toBe(EPHEMERAL.voteClosed);
    expect(await repo.getVotes(gameId, 1)).toEqual([]);
  });

  it("確かめてから保存するまでの間に締め切られた送信: 保存されず、「締め切られました」だけを伝える", async () => {
    const { repo, slack, gameId, deps, ref } = await voteDay();
    // 投票先を確かめるときには締め切られていた、という順を再現する
    deps.repo.getPlayer = async (id, userId) => {
      if (userId === "U2") await repo.changePhase(gameId, 1, "vote", "tallying");
      return repo.getPlayer(id, userId);
    };
    await handleVoteSubmit(deps, { userId: "U1", privateMetadata: ref, targetId: "U2" });
    expect(slack.ephemerals.map((e) => e.text)).toEqual([EPHEMERAL.voteClosed]);
    expect(await repo.getVotes(gameId, 1)).toEqual([]);
  });
});
