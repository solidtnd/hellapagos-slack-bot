import { handleHome } from "@/slack/handlers/home";
import { HOME_SCREENS } from "@/slack/ids";
import { newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { makeDeps } from "@test/workers/helpers/deps";
import { finishedGame } from "@test/workers/helpers/game";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

describe("App Home の表示", () => {
  it("「あなたの記録」は、開いた人ごとに自分の記録になる", async () => {
    await finishedGame({ U1: 3, U2: 1 });
    const deps = makeDeps("2026-12-15", 9);
    await handleHome(deps, { userId: "U1", screen: "me" });
    await handleHome(deps, { userId: "U2", screen: "me" });
    await handleHome(deps, { userId: "U3", screen: "me" });
    expect(deps.slack.homes.map((h) => h.userId)).toEqual(["U1", "U2", "U3"]);
    const [u1, u2, u3] = deps.slack.homes.map((h) => JSON.stringify(h.view));
    expect(u1).toContain("🐟×3");
    expect(u2).toContain("🐟×1");
    expect(u3).toContain("あなたの記録はまだありません");
  });

  it.each([
    ["summary", "🏝 みんなの記録"],
    ["ranking", "🏖 生存率ランキング"],
    ["me", "🙋 あなたの記録"],
    ["trends", "📊 傾向"],
    ["games", "📜 過去のゲーム"],
  ] as const)("%s を求められたら「%s」の画面を出す", async (screen, title) => {
    await finishedGame({ U1: 1 });
    const deps = makeDeps("2026-12-15", 9);
    await handleHome(deps, { userId: "U1", screen });
    const headers = deps.slack.homes[0]!.view.blocks.filter((b) => b.type === "header");
    expect(headers[0]?.text.text).toBe(title);
  });

  it("「みんなの記録」と「過去のゲーム」は同じ集計を使い、「あなたの記録」は集計を保存しない", async () => {
    await finishedGame({ U1: 1 });
    const deps = makeDeps("2026-12-15", 9);
    for (const screen of ["me", "summary", "games"] as const) await handleHome(deps, { userId: "U1", screen });
    const { results } = await env.DB.prepare("SELECT id FROM saved_stats").all();
    expect(results).toEqual([{ id: "games" }]);
  });

  it.each(HOME_SCREENS)("終わったゲームがなければ、%s を求められても短い文だけを出す", async (screen) => {
    await seedGame(newRepo());
    const deps = makeDeps("2026-12-14", 10);
    await handleHome(deps, { userId: "U1", screen });
    expect(deps.slack.homes[0]?.view.blocks).toHaveLength(2);
    expect(JSON.stringify(deps.slack.homes[0]?.view)).toContain("まだ記録はありません");
  });
});
