import type { NewAction } from "@/db/records";
import type { Repository } from "@/db/repository";
import { newAction } from "./db";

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
