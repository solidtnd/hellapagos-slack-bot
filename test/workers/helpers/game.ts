import type { NewAction } from "@/db/records";
import type { Repository } from "@/db/repository";
import { runEvening } from "@/jobs/evening";
import { runMorning } from "@/jobs/morning";
import { weatherOf } from "@test/helpers/weather";
import { newAction, newRepo, seedGame } from "./db";
import { makeDeps } from "./deps";
import { RecordingSlack } from "./slack";

/** ゲームに参加させ、その日のアクションを記録する（ハンドラーを通さない近道）。 */
export const act = async (
  repo: Repository,
  gameId: number,
  day: number,
  userId: string,
  partial: Partial<NewAction> = {},
): Promise<void> => {
  const existing = await repo.getPlayer(gameId, userId);
  const result = await repo.recordAction(gameId, day, newAction(userId, partial), existing ? null : { displayName: userId });
  if (result.status !== "ok") throw new Error(`アクションを記録できなかった: ${result.status}`);
};

/** 水汲み（水0）で、在庫を変えずにアクションだけする。 */
export const idle: Partial<NewAction> = { kind: "water", foodDelta: 0, waterDelta: 0, woodDelta: 0 };

/** 1日目から7日目までの日付（営業日）。 */
export const DATES = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"];

/**
 * 1日目（DATES[0]）に嵐が来るゲームで、夕方の処理の前までを済ませる。
 * U1 が木材6でいかだを1席作り、others は何もしない。食料と水は足りるので、乗れるのは1人になる。
 */
export const hurricaneDay = async (others: readonly string[]) => {
  const repo = newRepo();
  const slack = new RecordingSlack();
  const gameId = await seedGame(repo, DATES[0], weatherOf({}, 1));
  await runMorning(makeDeps(DATES[0]!, 9, undefined, slack));
  await act(repo, gameId, 1, "U1", { kind: "wood", foodDelta: 0, woodDelta: 6, woodExtra: 5 });
  for (const userId of others) await act(repo, gameId, 1, userId, idle);
  return { repo, slack, gameId };
};

/** hurricaneDay の夕方の処理まで済ませ、投票の受付中にする。 */
export const hurricaneVote = async (others: readonly string[]) => {
  const started = await hurricaneDay(others);
  await runEvening(makeDeps(DATES[0]!, 17, undefined, started.slack));
  return started;
};

/** 1日目に全員が脱出して終わったゲームを作る。foods は、参加者ごとの釣った食料。 */
export const finishedGame = async (foods: Record<string, number>): Promise<void> => {
  const repo = newRepo();
  const gameId = await seedGame(repo);
  for (const [userId, foodDelta] of Object.entries(foods)) await act(repo, gameId, 1, userId, { foodDelta });
  await repo.batch([repo.escapeAllAlive(gameId), repo.finishGame(gameId, "escaped", DATES[0]!)]);
};
