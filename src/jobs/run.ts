/**
 * 朝と夕方の処理に共通の流れ。「状態を進める」→「投稿する」の2段階に分け、
 * 投稿に失敗しても状態はずれず、次に実行したときに投稿だけをやり直せるようにする。
 */

import { isBusinessDay, jstDate } from "@/calendar";
import { isAlreadyDoneError } from "@/db/errors";
import type { Deps } from "@/deps";
import { postPending } from "./post";

export interface JobReport {
  date: string;
  holiday: boolean;
}

/** 営業日なら、advance で状態を進めてから、まだ投稿していないものを投稿する。 */
export const runJob = async (deps: Deps, advance: (deps: Deps, today: string) => Promise<void>): Promise<JobReport> => {
  const today = jstDate(deps.clock.now());
  if (!isBusinessDay(today)) return { date: today, holiday: true };
  await advance(deps, today);
  await postPending(deps);
  return { date: today, holiday: false };
};

/** 状態を進める batch を実行する。「済んでいる」を表す制約違反は無視する。 */
export const runOnce = async (deps: Deps, statements: D1PreparedStatement[]): Promise<void> => {
  try {
    await deps.repo.batch(statements);
  } catch (e) {
    if (!isAlreadyDoneError(e)) throw e;
  }
};

/**
 * 投稿が、定時処理の予定時刻より前に出ていたか。出ていなければ、誰もボタンを見ていないので、その日の判定や集計をしない。
 * Slack の ts は投稿した時刻（UNIX 秒.連番）。
 */
export const postedBefore = (ts: string | null, at: Date): boolean => {
  return ts !== null && Number(ts.split(".")[0]) * 1000 < at.getTime();
};
