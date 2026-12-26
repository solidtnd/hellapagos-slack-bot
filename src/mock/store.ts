import { CLOCK_TABLE } from "@/jobs/virtual-clock";

/**
 * モック専用のテーブル。マイグレーションには入れず、/mock へのリクエストのたびに
 * CREATE TABLE IF NOT EXISTS で作る（テストの reset() でテーブルが消えても作り直せるように）。
 */

const MOCK_TABLES = [
  `CREATE TABLE IF NOT EXISTS mock_posts (
     id         INTEGER PRIMARY KEY AUTOINCREMENT,
     ts         TEXT    NOT NULL UNIQUE,
     channel    TEXT    NOT NULL,
     thread_ts  TEXT,
     user_id    TEXT,  -- 本人だけのメッセージなら、見える人。チャンネルの投稿なら NULL
     text       TEXT    NOT NULL,
     blocks     TEXT,
     edited     INTEGER NOT NULL DEFAULT 0,
     at         TEXT    NOT NULL  -- 投稿したときのモックの時刻
   )`,
  `CREATE TABLE IF NOT EXISTS mock_modals (
     user_id  TEXT PRIMARY KEY,
     view     TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS mock_homes (
     user_id  TEXT PRIMARY KEY,
     view     TEXT NOT NULL
   )`,
  CLOCK_TABLE,
];

/** ゲームのテーブル（初期化で全行を消す）。 */
const GAME_TABLES = ["votes", "consumptions", "actions", "players", "days", "job_runs", "games", "saved_stats"];

export const ensureMockTables = async (db: D1Database): Promise<void> => {
  await db.batch(MOCK_TABLES.map((sql) => db.prepare(sql)));
};

/** ゲームのテーブルとモック用のテーブルの全行を消す。ゲームの番号も1から振り直す。 */
export const resetAll = async (db: D1Database): Promise<void> => {
  const tables = [...GAME_TABLES, "mock_posts", "mock_modals", "mock_homes", "mock_clock"];
  await db.batch([
    ...tables.map((t) => db.prepare(`DELETE FROM ${t}`)),
    db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('games', 'mock_posts')"),
  ]);
};
