import type { Repository, NewAction } from "../../../src/db/repository";
import { newAction } from "./db";

/** 住人を参加させ、その日のアクションを記録する（ハンドラーを通さない近道）。 */
export async function act(
  repo: Repository,
  gameId: number,
  day: number,
  userId: string,
  partial: Partial<NewAction> = {},
): Promise<void> {
  const existing = await repo.getPlayer(gameId, userId);
  const result = await repo.recordAction(gameId, day, newAction(userId, partial), existing ? null : { displayName: userId });
  if (result.status !== "ok") throw new Error(`アクションを記録できなかった: ${result.status}`);
}

/** 水汲み（水0）で、在庫を変えずにアクションだけする。 */
export const idle: Partial<NewAction> = { kind: "water", foodDelta: 0, waterDelta: 0, woodDelta: 0 };
