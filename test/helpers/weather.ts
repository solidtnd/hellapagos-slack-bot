import { GAME_DAYS } from "@/game/constants";
import type { Weather } from "@/game/weather";

/** 天気を指定したゲーム全体の並び。指定のない日は水2。 */
export const weatherOf = (overrides: Partial<Record<number, Weather>> = {}, hurricaneDay = GAME_DAYS): Weather[] => {
  return Array.from({ length: GAME_DAYS }, (_, i) => overrides[i + 1] ?? { water: 2, hurricane: i + 1 === hurricaneDay });
};
