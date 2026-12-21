/**
 * 時刻を指定して定時処理を動かす。モックの画面と、dev の Worker の毎時の cron が使う。
 */

import { type Clock, EVENING_HOUR, fixedClock, isBusinessDay, jstDate, jstDateTime, MORNING_HOUR, nextJobTimeFrom } from "@/calendar";
import type { Deps } from "@/deps";
import { ensureClockTable, readMockNow, writeMockNow } from "@/mock/clock";
import { runEvening } from "./evening";
import { runMorning } from "./morning";
import type { JobReport } from "./run";

export type JobAtReport = { job: "morning" | "evening" | null } & Partial<JobReport>;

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
  const target = nextJobTimeFrom(await readMockNow(db, scheduled), scheduled);
  await writeMockNow(db, target);
  return runJobAt(makeDeps(fixedClock(target)));
};
