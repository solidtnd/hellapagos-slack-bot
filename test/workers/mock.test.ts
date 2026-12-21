import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { AppEnv } from "../../src/env";
import worker from "../../src/index";
import { ACTION_IDS } from "../../src/slack/ids";
import { resetDb } from "./helpers/db";

beforeEach(resetDb);

const mockEnv: AppEnv = { ...env, MOCK: "1" };

type State = {
  nowLabel: string;
  now: string;
  posts: {
    ts: string;
    text: string;
    ephemeral: boolean;
    blocks: { type: string; elements?: { action_id: string; value: string }[] }[];
    replies: { text: string }[];
  }[];
  modal: { callback_id: string; private_metadata: string } | null;
  debug: { game: { id: number; currentDay: number; status: string }; players: { userId: string; status: string }[] } | null;
};

type DummyResult = { done: number; skipped: { reason: string; count: number }[] };

async function call<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const init = body === undefined ? {} : { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } };
  const res = await worker.fetch(new Request(`http://localhost/mock/api/${path}`, init), mockEnv, createExecutionContext());
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

const state = (user = "U_AOI") => call<State>(`state?user=${user}`);

/** 最新の朝の投稿のボタンの value。 */
async function todayRef(): Promise<string> {
  const s = await state();
  const morning = [...s.posts].reverse().find((p) => p.text.endsWith("の朝"))!;
  return morning.blocks.find((b) => b.type === "actions")!.elements![0]!.value;
}

/** 2030-01-07（月）9:00 から始める。実行する日に左右されないよう、先の日付を使う。 */
async function startAt(date = "2030-01-07", hour = 9) {
  return call<{ report: { job: string; holiday: boolean; date: string } }>("advance", { mode: "date", date, hour });
}

describe("モックの画面", () => {
  it("HTML と、そこから読み込む CSS と JavaScript を返す", async () => {
    const get = (path: string) => worker.fetch(new Request(`http://localhost${path}`), mockEnv, createExecutionContext());
    const html = await get("/mock");
    expect(html.headers.get("content-type")).toContain("text/html");
    const text = await html.text();
    expect(text).toContain('href="/mock/page.css"');
    expect(text).toContain('src="/mock/page.js"');
    expect((await get("/mock/page.css")).headers.get("content-type")).toContain("text/css");
    expect(await (await get("/mock/page.js")).text()).toContain("function refresh()");
  });
});

describe("モックの API", () => {
  it("ゲームの開始、3人の参加、夕方、翌朝までを進めると、投稿が順に記録され、2日目の朝の投稿がある", async () => {
    expect((await startAt()).report).toMatchObject({ job: "morning", holiday: false, date: "2030-01-07" });
    const ref = await todayRef();
    for (const userId of ["U_AOI", "U_HARU", "U_KAI"]) {
      await call("action", { userId, actionId: ACTION_IDS.fish, value: ref });
    }
    await call("advance", { mode: "next" });
    await call("advance", { mode: "next" });

    const s = await state();
    expect(s.nowLabel).toContain("2030/01/08");
    const titles = s.posts.map((p) => p.text);
    expect(titles).toEqual([
      "🏝 ヘルパゴス 第1ゲーム ─ 1日目の朝",
      "🏝 ヘルパゴス 第1ゲーム ─ 1日目の夕方",
      "🏝 ヘルパゴス 第1ゲーム ─ 2日目の朝",
    ]);
    // スレッドには、流れ着いたことと釣りの結果が3人分
    expect(s.posts[0]!.replies).toHaveLength(6);
  });

  it("伐採ボタンの押下で、そのユーザーの開いているモーダルが記録され、送信で閉じる", async () => {
    await startAt();
    const ref = await todayRef();
    await call("action", { userId: "U_HARU", actionId: ACTION_IDS.wood, value: ref });
    expect((await state("U_HARU")).modal?.callback_id).toBe("wood_modal");
    expect((await state("U_AOI")).modal).toBeNull();

    const modal = (await state("U_HARU")).modal!;
    await call("submit", { userId: "U_HARU", callbackId: modal.callback_id, privateMetadata: modal.private_metadata, extra: 0 });
    expect((await state("U_HARU")).modal).toBeNull();
    expect((await state()).posts[0]!.replies.map((r) => r.text)).toContain("🪓 はるさんが伐採で 🪵+1");
  });

  it("本人だけのメッセージは、そのユーザーの投稿の流れにだけ、送った順の位置で含まれる", async () => {
    await startAt();
    const ref = await todayRef();
    await call("action", { userId: "U_KAI", actionId: ACTION_IDS.fish, value: ref });
    await call("action", { userId: "U_KAI", actionId: ACTION_IDS.water, value: ref });
    await call("advance", { mode: "next" });

    const kai = (await state("U_KAI")).posts;
    expect(kai.map((p) => [p.text, p.ephemeral])).toEqual([
      ["🏝 ヘルパゴス 第1ゲーム ─ 1日目の朝", false],
      ["今日はもうアクション済みです。また明日！", true],
      ["🏝 ヘルパゴス 第1ゲーム ─ 1日目の夕方", false],
    ]);
    expect((await state("U_AOI")).posts.filter((p) => p.ephemeral)).toEqual([]);
  });

  it("時刻の進行は、土日、祝日、年末年始を飛ばす", async () => {
    // 2030-01-11（金）17:00 の次は、成人の日（1/14）を飛ばして 1/15（火）9:00
    await startAt("2030-01-11", 17);
    await call("advance", { mode: "next" });
    expect((await state()).nowLabel).toContain("2030/01/15");

    // 2030-12-27（金）17:00 の次は、年末年始と土日を飛ばして 2031-01-06（月）9:00
    await call("advance", { mode: "date", date: "2030-12-27", hour: 17 });
    await call("advance", { mode: "next" });
    expect((await state()).nowLabel).toContain("2031/01/06");
  });

  it("日付を指定して休業日に進むと、定時処理は何もしない", async () => {
    const res = await startAt("2030-01-12", 9);
    expect(res.report).toMatchObject({ job: "morning", holiday: true });
    expect((await state()).posts).toEqual([]);
  });

  it("時刻は先にしか進められない", async () => {
    await startAt("2030-01-08", 9);
    await expect(call("advance", { mode: "date", date: "2030-01-07", hour: 9 })).rejects.toThrow("先にしか");
  });

  it("ダミーを、選んだ行動でまとめて参加させられ、参加した日にもう一度行動させると行動済みとして対象外になる", async () => {
    await startAt();
    const added = await call<{ result: DummyResult }>("dummies/add", { count: 4, kind: "wood", extra: 0 });
    expect(added.result).toEqual({ done: 4, skipped: [] });
    const s = await state();
    expect(s.debug?.players).toHaveLength(4);
    expect(s.posts[0]!.replies.filter((r) => r.text.includes("伐採で 🪵+1"))).toHaveLength(4);

    const again = await call<{ result: DummyResult }>("dummies/act", { kind: "fish", extra: 0 });
    expect(again.result).toEqual({ done: 0, skipped: [{ reason: "今日は行動済み", count: 4 }] });
  });

  it("受付中でない段階では、ダミーは行動も投票もせず、その理由で対象外になる", async () => {
    await startAt();
    await call("dummies/add", { count: 3, kind: "fish", extra: 0 });
    // 行動の受付中は、投票の受付中ではない
    const vote = await call<{ result: DummyResult }>("dummies/vote", { target: "random" });
    expect(vote.result).toEqual({ done: 0, skipped: [{ reason: "投票の受付中ではない", count: 3 }] });

    // 夕方の処理の後は、行動の受付中ではない（「受付は終了」の本人だけのメッセージも出さない）
    await call("advance", { mode: "next" });
    const act = await call<{ result: DummyResult }>("dummies/act", { kind: "fish", extra: 0 });
    expect(act.result).toEqual({ done: 0, skipped: [{ reason: "行動の受付中ではない", count: 3 }] });
    const add = await call<{ result: DummyResult }>("dummies/add", { count: 2, kind: "fish", extra: 0 });
    expect(add.result).toEqual({ done: 0, skipped: [{ reason: "行動の受付中ではない", count: 2 }] });
  });

  it("初期化の後、新しいゲームが1から始まる状態になる", async () => {
    await startAt();
    await call("dummies/add", { count: 2, kind: "fish", extra: 0 });
    await call("reset", {});
    const empty = await state();
    expect(empty.posts).toEqual([]);
    expect(empty.debug).toBeNull();

    await startAt("2030-01-08", 9);
    expect((await state()).debug?.game.id).toBe(1);
  });

  // text/plain などの POST は、ブラウザが事前の確認なしに他のサイトから送れる。JSON に限ると、他のサイトからは CORS で止まる
  it("Content-Type が JSON でない POST は 400 になり、何も変えない", async () => {
    await startAt();
    const res = await worker.fetch(
      new Request("http://localhost/mock/api/reset", { method: "POST", body: "{}", headers: { "content-type": "text/plain" } }),
      mockEnv,
      createExecutionContext(),
    );
    expect(res.status).toBe(400);
    expect((await state()).debug?.game.id).toBe(1);
  });

  // 攻撃者のドメインを 127.0.0.1 に向け直す（DNS リバインディング）と、ブラウザは同じオリジンとして JSON の POST も送れる
  it("localhost と 127.0.0.1 以外のホスト名で来たリクエストは 403 になり、何も変えない", async () => {
    await startAt();
    const res = await worker.fetch(
      new Request("http://evil.example:8787/mock/api/reset", {
        method: "POST",
        body: "{}",
        headers: { "content-type": "application/json" },
      }),
      mockEnv,
      createExecutionContext(),
    );
    expect(res.status).toBe(403);
    const page = await worker.fetch(new Request("http://evil.example:8787/mock"), mockEnv, createExecutionContext());
    expect(page.status).toBe(403);
    expect((await state()).debug?.game.id).toBe(1);
    const local = await worker.fetch(new Request("http://127.0.0.1:8787/mock/api/state"), mockEnv, createExecutionContext());
    expect(local.status).toBe(200);
  });
});
