import type { AppEnv } from "@/env";
import { handleMock } from "@/mock/routes";
import { homeActionId } from "@/slack/ids";
import { newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { act } from "@test/workers/helpers/game";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

const mockEnv: AppEnv = { ...env, MOCK: "1" };

describe("ほかのサイトからの操作", () => {
  const reset = (host: string, contentType: string) => {
    const request = new Request(`http://${host}/mock/api/reset`, { method: "POST", headers: { "content-type": contentType }, body: "{}" });
    return handleMock(request, mockEnv);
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

describe("App Home", () => {
  const post = async (path: string, body: unknown) => {
    const request = new Request(`http://localhost/mock/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    expect((await handleMock(request, mockEnv)).status).toBe(200);
  };
  const homeOf = async (userId: string): Promise<string> => {
    const res = await handleMock(new Request(`http://localhost/mock/api/state?user=${userId}`), mockEnv);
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
