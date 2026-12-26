import { FIRST_HURRICANE_DAY } from "./constants";
import type { Rng } from "./random";

export interface Weather {
  water: 0 | 1 | 2 | 3;
  hurricane: boolean;
}

/** day 日目の天気。weathers は1日目からの並び。 */
export const weatherOn = (weathers: readonly Weather[], day: number): Weather => {
  return weathers[day - 1]!;
};

/** 嵐の日を除いた、1ゲーム分の天気。水 0/1/2/3 が 3/3/3/2 日。 */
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
 * 1ゲーム分の天気の並びを作る。
 * 嵐が来うる日より前には、嵐でない日だけをランダムに並べる。残りの日には、嵐と、残った嵐でない日を混ぜて並べる。
 */
export const createWeatherSequence = (rng: Rng): Weather[] => {
  const calm = shuffle(
    CALM_DAYS.map((water): Weather => ({ water, hurricane: false })),
    rng,
  );
  const earlyCount = FIRST_HURRICANE_DAY - 1;
  const early = calm.slice(0, earlyCount);
  const late = shuffle([...calm.slice(earlyCount), HURRICANE], rng);
  return [...early, ...late];
};
