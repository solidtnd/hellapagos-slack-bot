import { isAlreadyDoneError } from "@/db/repository";
import type { Deps } from "@/deps";

export interface JobReport {
  date: string;
  holiday: boolean;
}

/** batch を実行し、「済んでいる」を表す制約違反は無視する。 */
export const runOnce = async (deps: Deps, statements: D1PreparedStatement[]): Promise<void> => {
  try {
    await deps.repo.batch(statements);
  } catch (e) {
    if (!isAlreadyDoneError(e)) throw e;
  }
};
