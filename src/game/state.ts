import { SUPPLY_PER_PLAYER, WOOD_PER_SEAT } from "./constants";

export interface Stock {
  food: number;
  water: number;
  wood: number;
  rafts: number;
  woodProgress: number;
}
export interface ActionDelta {
  food: number;
  water: number;
  wood: number;
}

/** n 人の参加者が持ち込む物資の合計。 */
export const startingSupply = (n: number): { food: number; water: number } => {
  return { food: n * SUPPLY_PER_PLAYER.food, water: n * SUPPLY_PER_PLAYER.water };
};

/** その木材で用意できる、いかだの席の数。 */
export const raftSeats = (wood: number): number => Math.floor(wood / WOOD_PER_SEAT);

const withWood = (food: number, water: number, wood: number): Stock => {
  return { food, water, wood, rafts: raftSeats(wood), woodProgress: wood % WOOD_PER_SEAT };
};

/**
 * 在庫を記録の合計として求める。
 * @param registeredCount そのゲームに一度でも登録した人数（脱落者を含む）
 * @param consumptions 各日の消費で数えた生存者数
 */
export const deriveStock = (registeredCount: number, actions: readonly ActionDelta[], consumptions: readonly number[]): Stock => {
  const supply = startingSupply(registeredCount);
  let food = supply.food;
  let water = supply.water;
  let wood = 0;
  for (const a of actions) {
    food += a.food;
    water += a.water;
    wood += a.wood;
  }
  for (const survivors of consumptions) {
    food -= survivors;
    water -= survivors;
  }
  return withWood(food, water, wood);
};

/** 生存者がそれぞれ食料1と水1を消費した後の在庫。 */
export const consume = (stock: Stock, survivors: number): Stock => {
  return withWood(stock.food - survivors, stock.water - survivors, stock.wood);
};
