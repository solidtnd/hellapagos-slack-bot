import { ACTION_KINDS, BITE_ODDS, MAX_WOOD_EXTRA, VOYAGE_SUPPLY, type ActionKind, type WoodExtra } from "./constants";
import type { Rng } from "./random";
import { shortage, type Stock, type StockDelta } from "./stock";
import type { Weather } from "./weather";

/** 釣り: 食料 1, 2, 3 を確率 1/2, 1/3, 1/6 で得る。 */
export const fish = (rng: Rng): { food: 1 | 2 | 3 } => {
  const roll = rng.int(6);
  if (roll <= 2) return { food: 1 };
  if (roll <= 4) return { food: 2 };
  return { food: 3 };
};

/** 伐採で追加に挑戦できる数か。 */
export const isWoodExtra = (n: number): n is WoodExtra => Number.isInteger(n) && n >= 0 && n <= MAX_WOOD_EXTRA;

/**
 * 伐採: 確実な木材1に加え、咬まれなければ追加の k を得る。咬まれる確率は k / BITE_ODDS。
 * k = 0 のときは乱数を使わない。
 */
export const gatherWood = (extra: WoodExtra, rng: Rng): { wood: number; bitten: boolean } => {
  if (extra === 0) return { wood: 1, bitten: false };
  const bitten = rng.int(BITE_ODDS) < extra;
  return bitten ? { wood: 1, bitten: true } : { wood: 1 + extra, bitten: false };
};

/**
 * 夕方に足りない物資を集めるアクション。
 * 嵐でない日は消費（🐟と💧を1人1ずつ）、嵐の日は出航（席と、🐟と💧を1人 VOYAGE_SUPPLY ずつ）に対して足りないものを返す。
 */
const shortageActions = (stock: Stock, survivors: number, hurricane: boolean): ActionKind[] => {
  const short = shortage(stock, survivors, hurricane ? VOYAGE_SUPPLY : 1);
  return [
    ...(short.food > 0 ? (["fish"] as const) : []),
    ...(short.water > 0 ? (["water"] as const) : []),
    ...(hurricane && stock.rafts < survivors ? (["wood"] as const) : []),
  ];
};

/**
 * 未アクションの参加者の代行。伐採は追加0。
 * 快晴の日は水汲みを選ばない。足りない物資があればそれを集めるアクションを、足りていれば残りから等確率で選ぶ。
 * 足りない物資が複数あれば、その中から等確率で選ぶ（少ないほうを優先しない）。
 */
export const chooseAutoAction = (stock: Stock, survivors: number, weather: Weather, rng: Rng): ActionKind => {
  const choices = ACTION_KINDS.filter((k) => k !== "water" || weather.water > 0);
  const needed = shortageActions(stock, survivors, weather.hurricane).filter((k) => choices.includes(k));
  const pool = needed.length > 0 ? needed : choices;
  return pool[rng.int(pool.length)]!;
};

/** アクションの結果と、在庫の増減。 */
export interface ActionOutcome extends StockDelta {
  woodExtra: WoodExtra | null;
  bitten: boolean;
}

/** アクションの結果を判定し、記録する増減の形で返す。水汲みでは、その日の天気の水の量を得る。伐採以外では woodExtra は null。 */
export const rollAction = (kind: ActionKind, extra: WoodExtra, weather: Weather, rng: Rng): ActionOutcome => {
  if (kind === "fish") return { woodExtra: null, bitten: false, foodDelta: fish(rng).food, waterDelta: 0, woodDelta: 0 };
  if (kind === "water") return { woodExtra: null, bitten: false, foodDelta: 0, waterDelta: weather.water, woodDelta: 0 };
  const { wood, bitten } = gatherWood(extra, rng);
  return { woodExtra: extra, bitten, foodDelta: 0, waterDelta: 0, woodDelta: wood };
};
