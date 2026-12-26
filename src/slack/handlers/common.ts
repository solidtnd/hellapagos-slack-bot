import type { Day, Game } from "@/db/records";
import type { Deps } from "@/deps";
import { decodeDayRef } from "@/slack/ids";
import { EPHEMERAL, tell } from "./reply";

/**
 * ボタンやモーダルが、いまのゲームの今日の日に属するかを確かめる。
 * 違えば本人に伝えて null を返す。
 */
export const currentDayOf = async (
  deps: Deps,
  userId: string,
  encodedRef: string | undefined,
): Promise<{ game: Game; day: Day } | null> => {
  const ref = decodeDayRef(encodedRef);
  const game = await deps.repo.getActiveGame();
  if (!game) {
    await tell(deps, userId, ref ? EPHEMERAL.stale : EPHEMERAL.noGame);
    return null;
  }
  if (ref?.gameId !== game.id || ref.day !== game.currentDay) {
    await tell(deps, userId, EPHEMERAL.stale);
    return null;
  }
  return { game, day: await deps.repo.getCurrentDay(game) };
};
