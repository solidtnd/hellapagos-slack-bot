import { jstDate, jstDateTime } from "@/calendar";

/**
 * モックの時刻。テーブルに保存し、リクエストのたびに読む。
 * 時刻は先にしか進めない（days.date が UNIQUE なので、戻すと同じ日を作れなくなる）。
 */

/** 時刻を保存するテーブル。モックと dev の定時処理の両方が使う。マイグレーションには入れない。 */
export const CLOCK_TABLE = "CREATE TABLE IF NOT EXISTS mock_clock (id INTEGER PRIMARY KEY CHECK (id = 1), now TEXT NOT NULL)";

export const ensureClockTable = async (db: D1Database): Promise<void> => {
  await db.prepare(CLOCK_TABLE).run();
};

/** 保存した時刻。まだなければ、今日の 8:00（日本時間）から始める。 */
export const readMockNow = async (db: D1Database, systemNow: Date): Promise<Date> => {
  const row = await db.prepare("SELECT now FROM mock_clock WHERE id = 1").first<{ now: string }>();
  return row ? new Date(row.now) : jstDateTime(jstDate(systemNow), 8);
};

export const writeMockNow = async (db: D1Database, instant: Date): Promise<void> => {
  await db
    .prepare("INSERT INTO mock_clock (id, now) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET now = excluded.now")
    .bind(instant.toISOString())
    .run();
};
