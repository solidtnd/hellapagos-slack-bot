/** モックの画面に返す状態。選んだユーザーに見える投稿とモーダルと App Home、デバッグ欄に出すゲームの記録。 */

import { isBusinessDay, jstDate, nextJobTime } from "@/calendar";
import { Repository } from "@/db/repository";
import type { AppEnv } from "@/env";
import { currentStock } from "@/game/stock";
import { FIXED_USERS, isDummy, mockUserName } from "./users";

export type Json = Record<string, unknown>;

const JST_LABEL = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export const mockState = async (env: AppEnv, now: Date, userId: string): Promise<Json> => {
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
    dummies = records.players.filter((p) => isDummy(p.userId)).map((p) => p.userId);
    const name = (id: string) => records.players.find((p) => p.userId === id)?.displayName ?? mockUserName(id);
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
      stock: currentStock(records),
      days: days.map((d) => ({ day: d.day, date: d.date, phase: d.phase, voteKind: d.voteKind, eliminateCount: d.eliminateCount })),
      players: records.players.map((p) => ({
        name: p.displayName,
        userId: p.userId,
        status: p.status,
        joinedDay: p.joinedDay,
        bittenDays: p.bittenDays,
        eliminatedDay: p.eliminatedDay,
        actedToday: records.actions.some((a) => a.day === game.currentDay && a.userId === p.userId),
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
