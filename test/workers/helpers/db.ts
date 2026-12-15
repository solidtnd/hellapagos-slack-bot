import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { Repository, type NewAction } from "../../../src/db/repository";
import type { Weather } from "../../../src/game/weather";

/** D1 を空にして、マイグレーションを当て直す。beforeEach で呼ぶ。 */
export async function resetDb(): Promise<void> {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
}

/** 天気を指定した12日分の並び。指定のない日は水2。 */
export function weatherOf(overrides: Partial<Record<number, Weather>> = {}, hurricaneDay = 12): Weather[] {
  return Array.from({ length: 12 }, (_, i) => {
    const day = i + 1;
    return overrides[day] ?? { water: 2, hurricane: day === hurricaneDay };
  });
}

/** アクティブなゲームと1日目を作り、そのゲームの ID を返す。 */
export async function seedGame(repo: Repository, date = "2026-12-14", weather = weatherOf()): Promise<number> {
  await repo.batch(repo.createGame(weather, date));
  const game = await repo.getActiveGame();
  if (!game) throw new Error("ゲームを作れなかった");
  return game.id;
}

/** 新しいアクションの値を作る。 */
export function newAction(userId: string, partial: Partial<NewAction> = {}): NewAction {
  return {
    userId,
    kind: "fish",
    isAuto: false,
    woodExtra: null,
    bitten: false,
    foodDelta: 1,
    waterDelta: 0,
    woodDelta: 0,
    createdAt: "2026-12-14T01:00:00.000Z",
    ...partial,
  };
}

export function newRepo(): Repository {
  return new Repository(env.DB);
}
