import { Repository } from "@/db/repository";
import type { AppEnv } from "@/env";
import worker from "@/index";
import { ensureClockTable, readVirtualNow, writeVirtualNow } from "@/jobs/virtual-clock";
import config from "@root/cloudflare.config";
import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { stubSlackApi } from "./helpers/slack-api";

beforeEach(resetDb);

const mockEnv: AppEnv = { ...env, MOCK: "1" };
const prodEnv: AppEnv = { ...env, MOCK: undefined };

const scheduled = async (cron: string, iso: string, e: AppEnv) => {
  const controller = createScheduledController({ scheduledTime: new Date(iso), cron });
  await worker.scheduled(controller, e);
};

describe("scheduled()", () => {
  it("開発用の設定の cron は月〜金の指定で、scheduled() が処理できる", async () => {
    const { worker: settings } = config({ mode: "development", isPreview: false });
    const schedules = settings.triggers.map((t) => t.schedule);
    expect(schedules).toHaveLength(1);
    // Cloudflare の曜日の番号は 1 が日曜なので、1-5 と書くと日〜木になる
    expect(schedules[0]).toMatch(/ MON-FRI$/);
    await scheduled(schedules[0]!, "2026-12-14T00:00:00Z", mockEnv);
    expect(await new Repository(env.DB).getActiveGame()).not.toBeNull();
  });

  it("本番の設定の cron は朝と夕方の2つで、scheduled() が順に処理できる", async () => {
    const { worker: settings } = config({ mode: "production", isPreview: false });
    const schedules = settings.triggers.map((t) => t.schedule);
    expect(schedules).toHaveLength(2);
    await scheduled(schedules[0]!, "2026-12-14T00:00:00Z", mockEnv);
    await scheduled(schedules[1]!, "2026-12-14T08:00:00Z", mockEnv);
    const repo = new Repository(env.DB);
    const game = await repo.getActiveGame();
    expect(await repo.getDay(game!.id, 1)).toMatchObject({ date: "2026-12-14", phase: "closed" });
  });

  it("0 0 * * MON-FRI で朝の処理、0 8 * * MON-FRI で夕方の処理が動く（時刻は scheduledTime から作る）", async () => {
    const repo = new Repository(env.DB);
    // 2026-12-14（月）の 9:00 と 17:00（日本時間）。テストを実行する日に左右されない
    await scheduled("0 0 * * MON-FRI", "2026-12-14T00:00:00Z", mockEnv);
    const game = await repo.getActiveGame();
    expect(game?.startedOn).toBe("2026-12-14");
    expect((await repo.getDay(game!.id, 1))?.morningTs).not.toBeNull();

    await scheduled("0 8 * * MON-FRI", "2026-12-14T08:00:00Z", mockEnv);
    expect((await repo.getDay(game!.id, 1))?.phase).toBe("closed");
  });

  it("休業日の scheduledTime なら何もしない", async () => {
    await scheduled("0 0 * * MON-FRI", "2026-12-29T00:00:00Z", mockEnv);
    expect(await new Repository(env.DB).getActiveGame()).toBeNull();
  });

  describe("MOCK でないとき", () => {
    let api: ReturnType<typeof stubSlackApi>;
    afterEach(() => api.restore());

    it("朝の投稿を、Slack API でボットトークンを使ってチャンネルに出す", async () => {
      api = stubSlackApi();
      await scheduled("0 0 * * MON-FRI", "2026-12-14T00:00:00Z", prodEnv);
      const [post] = api.of("chat.postMessage");
      expect(post?.authorization).toBe(`Bearer ${env.SLACK_BOT_TOKEN}`);
      expect(post?.params.channel).toBe(env.CHANNEL_ID);
      expect(post?.params.text).toContain("1日目");
    });

    it("朝の投稿が Slack で消されていても、夕方の投稿を出し、翌朝は次の日へ進む", async () => {
      api = stubSlackApi({ "chat.update": { ok: false, error: "message_not_found" } });
      await scheduled("0 0 * * MON-FRI", "2026-12-14T00:00:00Z", prodEnv);
      await scheduled("0 8 * * MON-FRI", "2026-12-14T08:00:00Z", prodEnv);
      await scheduled("0 0 * * MON-FRI", "2026-12-15T00:00:00Z", prodEnv);
      expect(api.of("chat.postMessage").map((c) => c.params.text)).toEqual([
        "🏝 ヘルパゴス 第1ゲーム ─ 1日目の朝",
        "🏝 ヘルパゴス 第1ゲーム ─ 1日目の夕方",
        "🏝 ヘルパゴス 第1ゲーム ─ 2日目の朝",
      ]);
    });

    it("開発用の cron（0 0-9 * * MON-FRI）は、仮の時刻を次の定時へ進めて、その定時処理を Slack API で出す", async () => {
      api = stubSlackApi();
      await scheduled("0 0-9 * * MON-FRI", "2026-12-14T00:00:00Z", prodEnv);
      expect(await readVirtualNow(env.DB, new Date())).toEqual(new Date("2026-12-14T00:00:00Z"));
      expect(api.of("chat.postMessage")[0]?.params.text).toContain("1日目");

      // 1時間後の起動では、同じ日の 17:00 の夕方の処理になる
      await scheduled("0 0-9 * * MON-FRI", "2026-12-14T01:00:00Z", prodEnv);
      expect(await readVirtualNow(env.DB, new Date())).toEqual(new Date("2026-12-14T08:00:00Z"));
    });
  });

  it("本番の cron は、仮の時刻を使わず予定時刻で動く", async () => {
    await ensureClockTable(env.DB);
    await writeVirtualNow(env.DB, new Date("2027-01-12T00:00:00Z"));
    await scheduled("0 0 * * MON-FRI", "2026-12-14T00:00:00Z", mockEnv);
    expect((await new Repository(env.DB).getActiveGame())?.startedOn).toBe("2026-12-14");
    expect(await readVirtualNow(env.DB, new Date())).toEqual(new Date("2027-01-12T00:00:00Z"));
  });

  it("知らない cron なら例外にする", async () => {
    await expect(scheduled("0 3 * * *", "2026-12-14T03:00:00Z", mockEnv)).rejects.toThrow("知らない cron");
  });
});

describe("fetch()", () => {
  it("MOCK がないとき、/mock と /mock/api は 404", async () => {
    expect((await worker.fetch(new Request("http://localhost/mock"), prodEnv, createExecutionContext())).status).toBe(404);
    expect((await worker.fetch(new Request("http://localhost/mock/api/state"), prodEnv, createExecutionContext())).status).toBe(404);
  });

  it("MOCK=1 のとき、/mock は HTML を返す", async () => {
    const res = await worker.fetch(new Request("http://localhost/mock"), mockEnv, createExecutionContext());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("ヘルパゴス モック");
  });
});
