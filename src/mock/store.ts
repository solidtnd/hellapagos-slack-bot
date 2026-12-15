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
     text       TEXT    NOT NULL,
     blocks     TEXT,
     edited     INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS mock_ephemerals (
     id       INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id  TEXT NOT NULL,
     text     TEXT NOT NULL,
     at       TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS mock_modals (
     user_id  TEXT PRIMARY KEY,
     view     TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS mock_clock (
     id   INTEGER PRIMARY KEY CHECK (id = 1),
     now  TEXT NOT NULL
   )`,
];

/** ゲームのテーブル（初期化で全行を消す）。 */
const GAME_TABLES = ["votes", "consumptions", "actions", "players", "days", "job_runs", "games"];

export async function ensureMockTables(db: D1Database): Promise<void> {
  await db.batch(MOCK_TABLES.map((sql) => db.prepare(sql)));
}

/** ゲームのテーブルとモック用のテーブルの全行を消す。ゲームの番号も1から振り直す。 */
export async function resetAll(db: D1Database): Promise<void> {
  const tables = [...GAME_TABLES, "mock_posts", "mock_ephemerals", "mock_modals", "mock_clock"];
  await db.batch([
    ...tables.map((t) => db.prepare(`DELETE FROM ${t}`)),
    db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('games', 'mock_posts', 'mock_ephemerals')"),
  ]);
}
