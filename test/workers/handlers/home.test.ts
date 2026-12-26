import { handleHome } from "@/slack/handlers/home";
import { HOME_SCREENS } from "@/slack/ids";
import { newRepo, resetDb, seedGame } from "@test/workers/helpers/db";
import { act } from "@test/workers/helpers/game";
import { makeDeps } from "@test/workers/helpers/slack";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

const finishedGame = async () => {
  const repo = newRepo();
  const gameId = await seedGame(repo);
  await act(repo, gameId, 1, "U1", { foodDelta: 3 });
  await act(repo, gameId, 1, "U2", { foodDelta: 1 });
  await repo.batch([repo.escapeAllAlive(gameId), repo.finishGame(gameId, "escaped", "2026-12-14")]);
};

describe("App Home の表示", () => {
  it("「あなたの記録」は、開いた人ごとに自分の記録になる", async () => {
    await finishedGame();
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
  ])("%s を求められたら「%s」の画面を出す", async (screen, title) => {
    await finishedGame();
    const deps = makeDeps("2026-12-15", 9);
    await handleHome(deps, { userId: "U1", screen });
    const headers = deps.slack.homes[0]!.view.blocks.filter((b) => b.type === "header");
    expect(headers[0]?.text.text).toBe(title);
  });

  it("「みんなの記録」と「過去のゲーム」は同じ集計を使い、「あなたの記録」は集計を保存しない", async () => {
    await finishedGame();
    const deps = makeDeps("2026-12-15", 9);
    for (const screen of ["me", "summary", "games"]) await handleHome(deps, { userId: "U1", screen });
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

  it("知らない画面なら例外にする", async () => {
    await finishedGame();
    await expect(handleHome(makeDeps("2026-12-15", 9), { userId: "U1", screen: "unknown" })).rejects.toThrow("知らない画面");
  });
});
