/**
 * 仮の時刻で定時処理を動かす。何日も待たずにゲームを通して試すために、モックの画面と開発用の cron が使う。
 * 時刻は D1 に保存し、先にしか進めない（days.date が UNIQUE なので、戻すと同じ日を作れなくなる）。
 */

import { type Clock, EVENING_HOUR, fixedClock, isBusinessDay, jstDate, jstDateTime, MORNING_HOUR, nextJobTimeFrom } from "@/calendar";
import type { Deps } from "@/deps";
import { runEvening } from "./evening";
import { runMorning } from "./morning";
import type { JobReport } from "./run";

/** 仮の時刻を保存するテーブル。本番では使わないので、マイグレーションには入れない。 */
export const CLOCK_TABLE = "CREATE TABLE IF NOT EXISTS mock_clock (id INTEGER PRIMARY KEY CHECK (id = 1), now TEXT NOT NULL)";

export const ensureClockTable = async (db: D1Database): Promise<void> => {
  await db.prepare(CLOCK_TABLE).run();
};

/** 保存した仮の時刻。まだなければ、今日の 8:00（日本時間）から始める。 */
export const readVirtualNow = async (db: D1Database, systemNow: Date): Promise<Date> => {
  const row = await db.prepare("SELECT now FROM mock_clock WHERE id = 1").first<{ now: string }>();
  return row ? new Date(row.now) : jstDateTime(jstDate(systemNow), 8);
};

export const writeVirtualNow = async (db: D1Database, instant: Date): Promise<void> => {
  await db
    .prepare("INSERT INTO mock_clock (id, now) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET now = excluded.now")
    .bind(instant.toISOString())
    .run();
};

type JobAtReport = { job: "morning" | "evening" | null } & JobReport;

/** 時計の時刻が定時なら、その定時処理を実行する。 */
export const runJobAt = async (deps: Deps): Promise<JobAtReport> => {
  const instant = deps.clock.now();
  const date = jstDate(instant);
  if (instant.getTime() === jstDateTime(date, MORNING_HOUR).getTime()) return { job: "morning", ...(await runMorning(deps)) };
  if (instant.getTime() === jstDateTime(date, EVENING_HOUR).getTime()) return { job: "evening", ...(await runEvening(deps)) };
  return { job: null, date, holiday: !isBusinessDay(date) };
};

/**
 * 保存した仮の時刻を次の定時へ進め、その定時処理を実行する。
 * 進め先は、仮の時刻より後で、cron の予定時刻ちょうどかそれより後の定時。
 * 仮の時刻だけで決めると、しばらく止めていたあとに実際の時刻より遅れたままになり、
 * 投稿の ts（実際の時刻）より前の日として扱われて処理が飛ばされ続けるため。
 */
export const advanceAndRun = async (db: D1Database, scheduled: Date, makeDeps: (clock: Clock) => Deps): Promise<JobAtReport> => {
  await ensureClockTable(db);
  const target = nextJobTimeFrom(await readVirtualNow(db, scheduled), scheduled);
  await writeVirtualNow(db, target);
  return runJobAt(makeDeps(fixedClock(target)));
};
