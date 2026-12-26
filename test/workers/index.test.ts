import { Repository } from "@/db/repository";
import type { AppEnv } from "@/env";
import worker from "@/index";
import { ensureClockTable, readVirtualNow, writeVirtualNow } from "@/jobs/virtual-clock";
import { homeActionId } from "@/slack/ids";
import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// 設定ファイルはリポジトリの直下にあり、@/ と @test/ では書けない
// eslint-disable-next-line no-restricted-imports
import config from "../../cloudflare.config";
import { newRepo, resetDb, seedGame } from "./helpers/db";
import { act } from "./helpers/game";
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

describe("モックの API への、ほかのサイトからの操作", () => {
  const reset = (host: string, contentType: string) => {
    const request = new Request(`http://${host}/mock/api/reset`, { method: "POST", headers: { "content-type": contentType }, body: "{}" });
    return worker.fetch(request, mockEnv, createExecutionContext());
  };

  it("localhost 以外の名前で届いたリクエストは 403 で、何も変えない", async () => {
    await seedGame(newRepo());
    expect((await reset("evil.example", "application/json")).status).toBe(403);
    expect(await newRepo().getActiveGame()).not.toBeNull();
  });

  it("Content-Type が application/json でなければ 400 で、何も変えない", async () => {
    await seedGame(newRepo());
    expect((await reset("localhost", "text/plain")).status).toBe(400);
    expect(await newRepo().getActiveGame()).not.toBeNull();
  });
});

describe("モックの App Home", () => {
  const post = async (path: string, body: unknown) => {
    const request = new Request(`http://localhost/mock/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    expect((await worker.fetch(request, mockEnv, createExecutionContext())).status).toBe(200);
  };
  const homeOf = async (userId: string): Promise<string> => {
    const res = await worker.fetch(new Request(`http://localhost/mock/api/state?user=${userId}`), mockEnv, createExecutionContext());
    return JSON.stringify((await res.json<{ home: unknown }>()).home);
  };

  it("開いた人のホームだけができ、切り替えボタンで画面が変わり、初期化で消える", async () => {
    const repo = newRepo();
    const gameId = await seedGame(repo);
    await act(repo, gameId, 1, "U_AOI");
    await repo.batch([repo.escapeAllAlive(gameId), repo.finishGame(gameId, "escaped", "2026-12-14")]);

    await post("home", { userId: "U_AOI" });
    expect(await homeOf("U_AOI")).toContain("🏝 みんなの記録");
    expect(await homeOf("U_HARU")).toBe("null");

    await post("action", { userId: "U_AOI", actionId: homeActionId("games"), value: "games" });
    expect(await homeOf("U_AOI")).toContain("📜 過去のゲーム");

    await post("reset", {});
    expect(await homeOf("U_AOI")).toBe("null");
    // ゲームの番号は1から振り直されるので、保存した集計が残ると、次のゲームの記録として使われてしまう
    expect(await env.DB.prepare("SELECT id FROM saved_stats").first()).toBeNull();
  });
});
