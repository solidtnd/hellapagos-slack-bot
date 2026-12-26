/** D1 の制約違反の見分け。エラーの文言は公式の仕様ではないので、文言に頼る処理はここだけに置く。 */

/** D1 のエラーから、制約違反になった列（例: "job_runs.game_id, job_runs.day, job_runs.step"）を取り出す。 */
const constraintColumns = (error: unknown): string | null => {
  const messages: string[] = [];
  let e: unknown = error;
  while (e instanceof Error) {
    messages.push(e.message);
    e = e.cause;
  }
  const match = /(?:UNIQUE|PRIMARY KEY) constraint failed: ([^:\n]+)/.exec(messages.join("\n"));
  return match ? match[1]!.trim() : null;
};

/** アクションの主キーの重複（同じ人が同じ日に2回）か。 */
export const isDuplicateActionError = (error: unknown): boolean => {
  return constraintColumns(error)?.startsWith("actions.") ?? false;
};

/**
 * 定時処理の「済んでいる」を表す制約違反か。
 * job_runs の主キー、アクティブなゲームの一意（games_one_active）、days の主キーと date の一意だけを対象にする。
 * それ以外の制約違反はバグなので、呼び出し側で投げ直す。
 */
export const isAlreadyDoneError = (error: unknown): boolean => {
  const columns = constraintColumns(error);
  if (columns === null) return false;
  // 同じ日を2回作ろうとしたときは、days の主キーと date の両方に反する。SQLite は主キーの方を報告する
  return columns.startsWith("job_runs.") || columns === "games.status" || columns === "days.date" || columns === "days.game_id, days.day";
};
