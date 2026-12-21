import { FIRST_HURRICANE_DAY, GAME_DAYS } from "./constants";
import type { Rng } from "./random";

export interface Weather {
  water: 0 | 1 | 2 | 3;
  hurricane: boolean;
}

/** 嵐でない11日分。水 0/1/2/3 が 3/3/3/2 日。 */
const CALM_DAYS: readonly Weather["water"][] = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3];
const HURRICANE: Weather = { water: 2, hurricane: true };

const shuffle = <T>(items: T[], rng: Rng): T[] => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
};

/**
 * 12日分の天気の並びを作る。
 * 嵐と、嵐でない日からランダムに選んだ5日分を7〜12日目に、残りの6日分を1〜6日目に、それぞれランダムに並べる。
 */
export const createWeatherSequence = (rng: Rng): Weather[] => {
  const calm = shuffle(
    CALM_DAYS.map((water): Weather => ({ water, hurricane: false })),
    rng,
  );
  const earlyCount = FIRST_HURRICANE_DAY - 1;
  const early = calm.slice(0, earlyCount);
  const late = shuffle([...calm.slice(earlyCount), HURRICANE], rng);
  const days = [...early, ...late];
  if (days.length !== GAME_DAYS) throw new Error("天気の並びは12日分でなければならない");
  return days;
};
