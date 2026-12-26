import { runEvening } from "@/jobs/evening";
import { runMorning } from "@/jobs/morning";
import { ACTION_IDS, encodeDayRef, homeActionId, INPUT_IDS, MODAL_IDS } from "@/slack/ids";
import { weatherOf } from "@test/helpers/weather";
import { newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { makeDeps } from "@test/workers/helpers/deps";
import { act, idle } from "@test/workers/helpers/game";
import { RecordingSlack } from "@test/workers/helpers/slack";
import { stubSlackApi } from "@test/workers/helpers/slack-api";
import { buttonPayload, eventRequest, homeOpenedPayload, send, slackRequest, submissionPayload } from "@test/workers/helpers/slack-request";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

let api: ReturnType<typeof stubSlackApi>;
afterEach(() => api.restore());

/** 1日目の朝の投稿まで済ませる（その投稿は記録用の SlackPort に出す）。 */
const morning = async () => {
  const repo = newRepo();
  const gameId = await seedGame(repo, "2026-12-14");
  await runMorning(makeDeps("2026-12-14", 9, undefined, new RecordingSlack()));
  return { repo, gameId, ref: encodeDayRef({ gameId, day: 1 }) };
};

describe("/slack/events", () => {
  it("釣りのボタン: 参加者として登録してアクションを記録し、スレッドへの書き込みと朝の投稿の書き換えを Slack に送る", async () => {
    const { repo, gameId, ref } = await morning();
    api = stubSlackApi({ "users.info": { user: { profile: { display_name: "taro" } } } });

    const res = await send(await slackRequest(buttonPayload("U1", ACTION_IDS.fish, ref)));

    expect(res.status).toBe(200);
    expect(await repo.getPlayer(gameId, "U1")).toMatchObject({ displayName: "taro" });
    expect(await repo.hasActed(gameId, 1, "U1")).toBe(true);
    const morningTs = (await repo.getDay(gameId, 1))?.morningTs;
    expect(api.of("chat.postMessage").every((c) => c.params.thread_ts === morningTs)).toBe(true);
    expect(api.of("chat.postMessage").length).toBeGreaterThan(0);
    expect(api.of("chat.update")[0]?.params.ts).toBe(morningTs);
  });

  it("伐採のボタン: 押した人の trigger_id で、伐採のモーダルを開く", async () => {
    const { ref } = await morning();
    api = stubSlackApi();

    await send(await slackRequest(buttonPayload("U1", ACTION_IDS.wood, ref)));

    const [call] = api.of("views.open");
    expect(call?.params.trigger_id).toBe("trig-U1");
    expect(JSON.parse(call!.params.view!)).toMatchObject({ callback_id: MODAL_IDS.wood, private_metadata: ref });
  });

  it("伐採のモーダルの送信: 空の 200 でモーダルを閉じ、追加の本数つきで伐採を記録する", async () => {
    const { repo, gameId, ref } = await morning();
    api = stubSlackApi({ "users.info": { user: { profile: { display_name: "taro" } } } });

    const payload = submissionPayload("U1", MODAL_IDS.wood, ref, { [INPUT_IDS.woodExtra.block]: { [INPUT_IDS.woodExtra.action]: "2" } });
    const res = await send(await slackRequest(payload));

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
    const records = await repo.loadRecords(gameId);
    expect(records.actions).toEqual([expect.objectContaining({ userId: "U1", kind: "wood", woodExtra: 2 })]);
  });

  it("投票のモーダルの送信: 投票を記録し、本人だけのメッセージを送る", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo, "2026-12-14", weatherOf({}, 1));
    const slack = new RecordingSlack();
    await runMorning(makeDeps("2026-12-14", 9, undefined, slack));
    // 嵐の日に、U1 だけがいかだを1席作る → 投票の日になる
    await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
    await act(repo, gameId, 1, "U2", idle);
    await act(repo, gameId, 1, "U3", idle);
    await runEvening(makeDeps("2026-12-14", 17, undefined, slack));
    expect((await repo.getDay(gameId, 1))?.phase).toBe("vote");
    api = stubSlackApi();

    const ref = encodeDayRef({ gameId, day: 1 });
    const payload = submissionPayload("U1", MODAL_IDS.vote, ref, { [INPUT_IDS.voteTarget.block]: { [INPUT_IDS.voteTarget.action]: "U2" } });
    await send(await slackRequest(payload));

    expect(await repo.getVotes(gameId, 1)).toEqual([{ voterId: "U1", targetId: "U2" }]);
    expect(api.of("chat.postEphemeral")[0]?.params.user).toBe("U1");
  });

  it("署名が合わないリクエストは 401 で、何も記録せず Slack も呼ばない", async () => {
    const { repo, gameId, ref } = await morning();
    api = stubSlackApi();

    const res = await send(await slackRequest(buttonPayload("U1", ACTION_IDS.fish, ref), "wrong-secret"));

    expect(res.status).toBe(401);
    expect(await repo.hasActed(gameId, 1, "U1")).toBe(false);
    expect(api.calls).toEqual([]);
  });

  it("環境変数に SLACK_APP_TOKEN があっても署名を検証し、合わなければ 401 にする", async () => {
    const { repo, gameId, ref } = await morning();
    api = stubSlackApi();
    const withAppToken = { ...env, MOCK: undefined, SLACK_APP_TOKEN: "xapp-test" };
    const res = await send(await slackRequest(buttonPayload("U1", ACTION_IDS.fish, ref), "wrong-secret"), withAppToken);
    expect(res.status).toBe(401);
    expect(await repo.hasActed(gameId, 1, "U1")).toBe(false);
  });

  it("GET /slack/events は 404", async () => {
    api = stubSlackApi();
    expect((await send(new Request("http://localhost/slack/events"))).status).toBe(404);
  });
});

describe("App Home", () => {
  /** 表示中の画面（primary の切り替えボタン）の value。 */
  const shownScreen = (viewJson: string): string | undefined => {
    const view = JSON.parse(viewJson) as { type: string; blocks: { type: string; elements?: { style?: string; value: string }[] }[] };
    expect(view.type).toBe("home");
    return view.blocks.find((b) => b.type === "actions")?.elements?.find((e) => e.style === "primary")?.value;
  };

  const finishedGame = async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    await act(repo, gameId, 1, "U1");
    await repo.batch([repo.escapeAllAlive(gameId), repo.finishGame(gameId, "escaped", "2026-12-14")]);
  };

  it("ホームを開くと、開いた人のホームに「みんなの記録」を出す", async () => {
    await finishedGame();
    api = stubSlackApi();

    const res = await send(await eventRequest(homeOpenedPayload("U1", "home")));

    expect(res.status).toBe(200);
    expect(api.calls.map((c) => c.method)).toEqual(["views.publish"]);
    expect(api.calls[0]?.params.user_id).toBe("U1");
    expect(shownScreen(api.calls[0]!.params.view!)).toBe("summary");
  });

  it("メッセージのタブを開いたときは、何もしない", async () => {
    await finishedGame();
    api = stubSlackApi();
    expect((await send(await eventRequest(homeOpenedPayload("U1", "messages")))).status).toBe(200);
    expect(api.calls).toEqual([]);
  });

  it("署名が合わないイベントは 401 で、Slack を呼ばない", async () => {
    await finishedGame();
    api = stubSlackApi();
    expect((await send(await eventRequest(homeOpenedPayload("U1", "home"), "wrong-secret"))).status).toBe(401);
    expect(api.calls).toEqual([]);
  });

  it("イベントの送り先を登録するときの確認（url_verification）に、challenge の値を返す", async () => {
    api = stubSlackApi();
    const res = await send(await eventRequest({ type: "url_verification", token: "t", challenge: "abc123" }));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("abc123");
  });

  it("切り替えボタンを押すと、押した人のホームをその画面にする", async () => {
    await finishedGame();
    api = stubSlackApi();
    await send(await slackRequest(buttonPayload("U2", homeActionId("games"), "games")));
    expect(api.calls.map((c) => c.method)).toEqual(["views.publish"]);
    expect(api.calls[0]?.params.user_id).toBe("U2");
    expect(shownScreen(api.calls[0]!.params.view!)).toBe("games");
  });

  it("「ランキングと称号の説明を見る」を押すと、押した人の trigger_id でモーダルを開き、ホームは変えない", async () => {
    api = stubSlackApi();
    await send(await slackRequest(buttonPayload("U1", ACTION_IDS.homeHelp, "help")));
    expect(api.calls.map((c) => c.method)).toEqual(["views.open"]);
    expect(api.calls[0]?.params.trigger_id).toBe("trig-U1");
    expect(JSON.parse(api.calls[0]!.params.view!)).toMatchObject({ callback_id: MODAL_IDS.homeHelp });
  });
});
