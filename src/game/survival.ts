import { VOYAGE_SUPPLY } from "./constants";
import type { Stock } from "./stock";

// 記号: S = 夕方の時点の生存者数、N = 不足で脱落させる人数、K = 嵐の日にいかだで逃げられる人数。

export type GameOutcome = "escaped" | "all_dead" | "hurricane_lost" | "no_players";
export type VoteKind = "shortage" | "hurricane";

type EveningOutcome =
  /** 足りている。消費して、脱出の判定へ。嵐の日には返さない。 */
  | { type: "consume"; survivors: number }
  /** 嵐の日に全員が乗れる（S ≤ K）。消費して出航する。 */
  | { type: "escape"; survivors: number }
  | { type: "vote"; kind: VoteKind; eliminate: number }
  /** 嵐でない日に N ≥ S。 */
  | { type: "all_dead" }
  /** 嵐の日に K = 0。 */
  | { type: "hurricane_lost" };

/** K = min(席数, ⌊水 / VOYAGE_SUPPLY⌋, ⌊食料 / VOYAGE_SUPPLY⌋)。 */
export const hurricaneCapacity = (stock: Stock): number => {
  return Math.min(stock.rafts, Math.floor(stock.water / VOYAGE_SUPPLY), Math.floor(stock.food / VOYAGE_SUPPLY));
};

/**
 * 夕方の生存チェック。嵐でない日は、N = S - min(水, 食料) 人が足りないかで決める。
 * 嵐の日は、その判定の代わりに K で決める（S ≤ K なら全員が出航、K = 0 なら全員が脱落、それ以外は S - K 人を投票で脱落）。
 * survivors ≥ 1 が前提。
 */
export const evaluateEvening = (stock: Stock, survivors: number, isHurricane: boolean): EveningOutcome => {
  if (isHurricane) {
    const capacity = hurricaneCapacity(stock);
    if (capacity === 0) return { type: "hurricane_lost" };
    if (survivors <= capacity) return { type: "escape", survivors };
    return { type: "vote", kind: "hurricane", eliminate: survivors - capacity };
  }
  const eliminate = Math.max(0, survivors - Math.min(stock.water, stock.food));
  if (eliminate >= survivors) return { type: "all_dead" };
  if (eliminate > 0) return { type: "vote", kind: "shortage", eliminate };
  return { type: "consume", survivors };
};

/** 消費後の脱出の判定: 席数、水、食料がどれも S 以上。 */
export const canEscape = (stockAfterConsumption: Stock, survivors: number): boolean => {
  return (
    survivors >= 1 &&
    stockAfterConsumption.rafts >= survivors &&
    stockAfterConsumption.water >= survivors &&
    stockAfterConsumption.food >= survivors
  );
};
