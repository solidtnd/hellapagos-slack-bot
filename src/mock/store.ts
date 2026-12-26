import { CLOCK_TABLE } from "@/jobs/virtual-clock";

/**
 * モック専用のテーブルを作る SQL。
 * 本番のスキーマに入れないよう、マイグレーションには書かず、/mock へのリクエストのたびに、なければ作る。
 */
const MOCK_TABLES = {
  mock_posts: `CREATE TABLE IF NOT EXISTS mock_posts (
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
  mock_modals: `CREATE TABLE IF NOT EXISTS mock_modals (
     user_id  TEXT PRIMARY KEY,
     view     TEXT NOT NULL
   )`,
  mock_homes: `CREATE TABLE IF NOT EXISTS mock_homes (
     user_id  TEXT PRIMARY KEY,
     view     TEXT NOT NULL
   )`,
  mock_clock: CLOCK_TABLE,
};

/** ゲームのテーブル（初期化で全行を消す）。 */
const GAME_TABLES = ["votes", "consumptions", "actions", "players", "days", "job_runs", "games", "saved_stats"];

export const ensureMockTables = async (db: D1Database): Promise<void> => {
  await db.batch(Object.values(MOCK_TABLES).map((sql) => db.prepare(sql)));
};

/** ゲームのテーブルとモック用のテーブルの全行を消す。ゲームの番号も1から振り直す。 */
export const resetAll = async (db: D1Database): Promise<void> => {
  const tables = [...GAME_TABLES, ...Object.keys(MOCK_TABLES)];
  await db.batch([
    ...tables.map((t) => db.prepare(`DELETE FROM ${t}`)),
    db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('games', 'mock_posts')"),
  ]);
};
