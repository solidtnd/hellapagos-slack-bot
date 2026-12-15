import { ACTION_KINDS, type ActionKind, type WoodExtra } from "./constants";
import type { Rng } from "./random";
import type { Weather } from "./weather";

/** 釣り: 食料 1, 2, 3 を確率 1/2, 1/3, 1/6 で得る。 */
export function fish(rng: Rng): { food: 1 | 2 | 3 } {
  const roll = rng.int(6);
  if (roll <= 2) return { food: 1 };
  if (roll <= 4) return { food: 2 };
  return { food: 3 };
}

/** 水汲み: その日の天気の水の量を得る。 */
export function collectWater(weather: Weather): { water: number } {
  return { water: weather.water };
}

/**
 * 伐採: 確実な木材1に加え、咬まれなければ追加の k を得る。咬まれる確率は k/6。
 * k = 0 のときは乱数を使わない。
 */
export function gatherWood(extra: WoodExtra, rng: Rng): { wood: number; bitten: boolean } {
  if (extra === 0) return { wood: 1, bitten: false };
  const bitten = rng.int(6) < extra;
  return bitten ? { wood: 1, bitten: true } : { wood: 1 + extra, bitten: false };
}

/** 未アクションの住人の代行: 3種類を等確率で選ぶ。伐採は追加0。 */
export function chooseAutoAction(rng: Rng): ActionKind {
  return ACTION_KINDS[rng.int(ACTION_KINDS.length)]!;
}

export type ActionOutcome = {
  woodExtra: WoodExtra | null;
  bitten: boolean;
  foodDelta: number;
  waterDelta: number;
  woodDelta: number;
};

/** アクションの結果を判定し、記録する増減の形で返す。伐採以外では woodExtra は null。 */
export function rollAction(kind: ActionKind, extra: WoodExtra, weather: Weather, rng: Rng): ActionOutcome {
  if (kind === "fish") return { woodExtra: null, bitten: false, foodDelta: fish(rng).food, waterDelta: 0, woodDelta: 0 };
  if (kind === "water") return { woodExtra: null, bitten: false, foodDelta: 0, waterDelta: collectWater(weather).water, woodDelta: 0 };
  const { wood, bitten } = gatherWood(extra, rng);
  return { woodExtra: extra, bitten, foodDelta: 0, waterDelta: 0, woodDelta: wood };
}
