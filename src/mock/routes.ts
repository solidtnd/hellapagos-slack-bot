/**
 * モックの経路（/mock 以下）。MOCK=1 のときだけ index.ts から呼ばれる。
 * 画面は Worker が HTML の文字列として返す。
 */

import { EVENING_HOUR, fixedClock, isBusinessDay, jstDate, jstDateTime, MORNING_HOUR, nextJobTime } from "@/calendar";
import { Repository } from "@/db/repository";
import { createDeps } from "@/deps";
import type { AppEnv } from "@/env";
import { ACTION_KINDS, MAX_WOOD_EXTRA, type ActionKind, type WoodExtra } from "@/game/constants";
import { currentStock } from "@/game/records";
import { runJobAt } from "@/jobs/advance";
import { handleActionButton, handleWoodSubmit } from "@/slack/handlers/action";
import { handleHome, handleHomeHelp } from "@/slack/handlers/home";
import { handleVoteButton, handleVoteSubmit } from "@/slack/handlers/vote";
import { ACTION_IDS, HOME_SCREENS, homeActionId, MODAL_IDS } from "@/slack/ids";
import { readMockNow, writeMockNow } from "./clock";
import { actDummies, addDummies, voteDummies, type DummyChoice } from "./dummies";
import PAGE_JS from "./page.client.js" with { type: "text" };
import PAGE_CSS from "./page.css" with { type: "text" };
import PAGE_HTML from "./page.html" with { type: "text" };
import { MockSlack, mockTriggerId } from "./slack";
import { ensureMockTables, resetAll } from "./store";
import { FIXED_USERS, isDummy, mockUserName } from "./users";

type Json = Record<string, unknown>;

const json = (body: unknown, status = 200): Response => {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
};

const page = (body: string, type: string): Response => {
  return new Response(body, { headers: { "content-type": `${type}; charset=utf-8` } });
};

class BadRequest extends Error {}

export const makeMockDeps = (env: AppEnv, now: Date) => {
  const clock = fixedClock(now);
  return createDeps(env, clock, new MockSlack(env.DB, () => clock.now().toISOString()));
};

const JST_LABEL = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const state = async (env: AppEnv, now: Date, userId: string): Promise<Json> => {
  const db = env.DB;
  const repo = new Repository(db);
  const [posts, modal, home] = await Promise.all([
    db
      .prepare("SELECT ts, thread_ts, user_id, text, blocks, edited, at FROM mock_posts WHERE user_id IS NULL OR user_id = ? ORDER BY id")
      .bind(userId)
      .all<Json>(),
    db.prepare("SELECT view FROM mock_modals WHERE user_id = ?").bind(userId).first<{ view: string }>(),
    db.prepare("SELECT view FROM mock_homes WHERE user_id = ?").bind(userId).first<{ view: string }>(),
  ]);

  const parse = (p: Json) => ({
    ts: p.ts,
    at: p.at,
    text: p.text,
    ephemeral: p.user_id !== null,
    edited: p.edited === 1,
    blocks: p.blocks ? (JSON.parse(p.blocks as string) as unknown) : null,
  });
  const top = posts.results.filter((p) => !p.thread_ts).map((p) => ({ ...parse(p), replies: [] as unknown[] }));
  for (const p of posts.results.filter((p) => p.thread_ts)) top.find((t) => t.ts === p.thread_ts)?.replies.push(parse(p));

  const game = await repo.getLatestGame();
  let debug: Json | null = null;
  let dummies: string[] = [];
  if (game) {
    const [records, days, jobRuns] = await Promise.all([
      repo.loadRecords(game.id),
      repo.getDays(game.id),
      db.prepare("SELECT day, step, ran_at FROM job_runs WHERE game_id = ? ORDER BY day, ran_at").bind(game.id).all<Json>(),
    ]);
    const votes = await repo.getVotes(game.id, game.currentDay);
    dummies = records!.players.filter((p) => isDummy(p.userId)).map((p) => p.userId);
    const name = (id: string) => records!.players.find((p) => p.userId === id)?.displayName ?? mockUserName(id);
    debug = {
      game: {
        id: game.id,
        status: game.status,
        outcome: game.outcome,
        currentDay: game.currentDay,
        startedOn: game.startedOn,
        endedOn: game.endedOn,
      },
      weather: game.weather,
      stock: currentStock(records!),
      days: days.map((d) => ({ day: d.day, date: d.date, phase: d.phase, voteKind: d.voteKind, eliminateCount: d.eliminateCount })),
      players: records!.players.map((p) => ({
        name: p.displayName,
        userId: p.userId,
        status: p.status,
        joinedDay: p.joinedDay,
        bittenDays: p.bittenDays,
        eliminatedDay: p.eliminatedDay,
        actedToday: records!.actions.some((a) => a.day === game.currentDay && a.userId === p.userId),
      })),
      votes: votes.map((v) => ({ voter: name(v.voterId), target: name(v.targetId) })),
      jobRuns: jobRuns.results,
    };
  }

  const today = jstDate(now);
  return {
    now: now.toISOString(),
    nowLabel: JST_LABEL.format(now),
    businessDay: isBusinessDay(today),
    nextJobLabel: JST_LABEL.format(nextJobTime(now)),
    users: [...FIXED_USERS, ...dummies.map((id) => ({ id, name: mockUserName(id), dummy: true }))],
    posts: top,
    modal: modal ? JSON.parse(modal.view) : null,
    home: home ? JSON.parse(home.view) : null,
    debug,
  };
};

const str = (body: Json, key: string): string => {
  const v = body[key];
  if (typeof v !== "string" || v === "") throw new BadRequest(`${key} がない`);
  return v;
};

const dummyChoice = (body: Json): DummyChoice => {
  const kind = body.kind;
  if (kind !== "random" && !ACTION_KINDS.includes(kind as ActionKind)) throw new BadRequest("kind が不正");
  const extra = Number(body.extra ?? 0);
  if (!Number.isInteger(extra) || extra < 0 || extra > MAX_WOOD_EXTRA) throw new BadRequest("extra が不正");
  return { kind: kind as DummyChoice["kind"], extra: extra as WoodExtra };
};

export const handleMock = async (request: Request, env: AppEnv): Promise<Response> => {
  const url = new URL(request.url);
  // 攻撃者のドメインを 127.0.0.1 に向け直されると（DNS リバインディング）、ブラウザは同じオリジンとして扱い、CORS では止まらない
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return json({ error: "Forbidden" }, 403);
  await ensureMockTables(env.DB);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "GET") {
    if (path === "/mock") return page(PAGE_HTML, "text/html");
    if (path === "/mock/page.css") return page(PAGE_CSS, "text/css");
    if (path === "/mock/page.js") return page(PAGE_JS, "text/javascript");
  }

  try {
    const now = await readMockNow(env.DB, new Date());
    if (request.method === "GET" && path === "/mock/api/state") {
      return json(await state(env, now, url.searchParams.get("user") ?? FIXED_USERS[0]!.id));
    }
    if (request.method !== "POST") return json({ error: "Not Found" }, 404);
    // text/plain などは、ブラウザが事前の確認なしに他のサイトから送れる。JSON に限り、開いた別のページからの操作を CORS で止める
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      throw new BadRequest("Content-Type は application/json にする");
    const body = (await request.json().catch(() => ({}))) as Json;
    const deps = makeMockDeps(env, now);

    switch (path) {
      case "/mock/api/action": {
        const userId = str(body, "userId");
        const input = { userId, actionId: str(body, "actionId"), value: str(body, "value"), triggerId: mockTriggerId(userId) };
        if (input.actionId === ACTION_IDS.vote) await handleVoteButton(deps, input);
        else if (input.actionId === ACTION_IDS.homeHelp) await handleHomeHelp(deps, input);
        else if (HOME_SCREENS.some((s) => homeActionId(s) === input.actionId)) await handleHome(deps, { userId, screen: input.value });
        else await handleActionButton(deps, input);
        return json({ ok: true });
      }
      case "/mock/api/home":
        // Slack が app_home_opened を送るのと同じく、開くたびに最初の画面に戻る
        await handleHome(deps, { userId: str(body, "userId"), screen: HOME_SCREENS[0] });
        return json({ ok: true });
      case "/mock/api/submit": {
        const userId = str(body, "userId");
        const callbackId = str(body, "callbackId");
        const privateMetadata = str(body, "privateMetadata");
        if (callbackId === MODAL_IDS.wood) {
          await handleWoodSubmit(deps, { userId, privateMetadata, extra: Number(body.extra) });
        } else if (callbackId === MODAL_IDS.vote) {
          await handleVoteSubmit(deps, { userId, privateMetadata, targetId: str(body, "targetId") });
        } else {
          throw new BadRequest(`知らないモーダル: ${callbackId}`);
        }
        await deps.slack.closeModal(userId);
        return json({ ok: true });
      }
      case "/mock/api/close-modal":
        await deps.slack.closeModal(str(body, "userId"));
        return json({ ok: true });
      case "/mock/api/advance": {
        let target: Date;
        if (body.mode === "next") {
          target = nextJobTime(now);
        } else if (body.mode === "date") {
          const hour = Number(body.hour ?? MORNING_HOUR);
          if (hour !== MORNING_HOUR && hour !== EVENING_HOUR) throw new BadRequest("hour は 9 か 17");
          target = jstDateTime(str(body, "date"), hour);
          if (Number.isNaN(target.getTime())) throw new BadRequest("date が不正");
          if (target <= now) throw new BadRequest("時刻は先にしか進められません（同じ日を2回作れないため）");
        } else if (body.mode === "rerun") {
          target = now;
        } else {
          throw new BadRequest("mode は next、date、rerun のどれか");
        }
        await writeMockNow(env.DB, target);
        return json({ ok: true, report: await runJobAt(makeMockDeps(env, target)) });
      }
      case "/mock/api/dummies/add":
        return json({ ok: true, result: await addDummies(deps, Math.min(30, Math.max(1, Number(body.count ?? 1))), dummyChoice(body)) });
      case "/mock/api/dummies/act":
        return json({ ok: true, result: await actDummies(deps, dummyChoice(body)) });
      case "/mock/api/dummies/vote":
        return json({ ok: true, result: await voteDummies(deps, typeof body.target === "string" ? body.target : "random") });
      case "/mock/api/reset":
        await resetAll(env.DB);
        return json({ ok: true });
      default:
        return json({ error: "Not Found" }, 404);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: message }, e instanceof BadRequest ? 400 : 500);
  }
};
