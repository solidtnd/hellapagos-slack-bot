/**
 * モックの経路（/mock 以下）。MOCK=1 のときだけ index.ts から呼ばれる。
 * 画面は Worker が HTML の文字列として返す。
 */

import { EVENING_HOUR, fixedClock, jstDateTime, MORNING_HOUR, nextJobTime } from "@/calendar";
import type { AppEnv } from "@/env";
import { isWoodExtra } from "@/game/actions";
import { ACTION_KINDS, type ActionKind } from "@/game/constants";
import { readVirtualNow, runJobAt, writeVirtualNow } from "@/jobs/virtual-clock";
import { handleActionButton, handleWoodSubmit } from "@/slack/handlers/action";
import { handleHome, handleHomeHelp } from "@/slack/handlers/home";
import { handleVoteButton, handleVoteSubmit } from "@/slack/handlers/vote";
import { ACTION_IDS, HOME_SCREENS, homeActionId, MODAL_IDS } from "@/slack/ids";
import { createMockDeps } from "./deps";
import { actDummies, addDummies, voteDummies, type DummyChoice } from "./dummies";
import PAGE_JS from "./page.client.js" with { type: "text" };
import PAGE_CSS from "./page.css" with { type: "text" };
import PAGE_HTML from "./page.html" with { type: "text" };
import { mockTriggerId } from "./slack";
import { mockState, type Json } from "./state";
import { ensureMockTables, resetAll } from "./store";
import { FIXED_USERS } from "./users";

const json = (body: unknown, status = 200): Response => {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
};

const page = (body: string, type: string): Response => {
  return new Response(body, { headers: { "content-type": `${type}; charset=utf-8` } });
};

class BadRequest extends Error {}

const str = (body: Json, key: string): string => {
  const v = body[key];
  if (typeof v !== "string" || v === "") throw new BadRequest(`${key} がない`);
  return v;
};

const dummyChoice = (body: Json): DummyChoice => {
  const kind = body.kind;
  if (kind !== "random" && !ACTION_KINDS.includes(kind as ActionKind)) throw new BadRequest("kind が不正");
  const extra = Number(body.extra ?? 0);
  if (!isWoodExtra(extra)) throw new BadRequest("extra が不正");
  return { kind: kind as DummyChoice["kind"], extra };
};

export const handleMock = async (request: Request, env: AppEnv): Promise<Response> => {
  const url = new URL(request.url);
  // 攻撃者のドメインを 127.0.0.1 に向け直されると（DNS リバインディング）、ブラウザは同じオリジンとして扱い、CORS では止まらない
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return json({ error: "Forbidden" }, 403);
  await ensureMockTables(env.DB);
  const path = url.pathname.replace(/\/+$/, "");

  if (request.method === "GET") {
    if (path === "/mock") return page(PAGE_HTML, "text/html");
    if (path === "/mock/page.css") return page(PAGE_CSS, "text/css");
    if (path === "/mock/page.js") return page(PAGE_JS, "text/javascript");
  }

  try {
    const now = await readVirtualNow(env.DB, new Date());
    const deps = createMockDeps(env, fixedClock(now));
    if (request.method === "GET" && path === "/mock/api/state") {
      return json(await mockState(env.DB, deps, url.searchParams.get("user") ?? FIXED_USERS[0]!.id));
    }
    if (request.method !== "POST") return json({ error: "Not Found" }, 404);
    // text/plain などは、ブラウザが事前の確認なしに他のサイトから送れる。JSON に限り、開いた別のページからの操作を CORS で止める
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      throw new BadRequest("Content-Type は application/json にする");
    const body = (await request.json().catch(() => ({}))) as Json;

    switch (path) {
      case "/mock/api/action": {
        const userId = str(body, "userId");
        const actionId = str(body, "actionId");
        const input = { userId, value: str(body, "value"), triggerId: mockTriggerId(userId) };
        const kind = ACTION_KINDS.find((k) => ACTION_IDS[k] === actionId);
        const screen = HOME_SCREENS.find((s) => homeActionId(s) === actionId);
        if (kind) await handleActionButton(deps, { ...input, kind });
        else if (screen) await handleHome(deps, { userId, screen });
        else if (actionId === ACTION_IDS.vote) await handleVoteButton(deps, input);
        else if (actionId === ACTION_IDS.homeHelp) await handleHomeHelp(deps, input);
        else throw new BadRequest(`知らないボタン: ${actionId}`);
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
          if (hour !== MORNING_HOUR && hour !== EVENING_HOUR) throw new BadRequest(`hour は ${MORNING_HOUR} か ${EVENING_HOUR}`);
          target = jstDateTime(str(body, "date"), hour);
          if (Number.isNaN(target.getTime())) throw new BadRequest("date が不正");
          if (target <= now) throw new BadRequest("時刻は先にしか進められません（同じ日を2回作れないため）");
        } else if (body.mode === "rerun") {
          target = now;
        } else {
          throw new BadRequest("mode は next、date、rerun のどれか");
        }
        await writeVirtualNow(env.DB, target);
        return json({ ok: true, report: await runJobAt(createMockDeps(env, fixedClock(target))) });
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
