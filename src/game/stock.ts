/** 島の在庫。記録を数値で上書きせず、いつも記録の合計として求めるので、同じ記録からは同じ在庫になる。 */

import { SUPPLY_PER_PLAYER, WOOD_PER_SEAT } from "./constants";

export interface Stock {
  food: number;
  water: number;
  wood: number;
  rafts: number;
  woodProgress: number;
}
/** アクションによる増減。 */
export interface StockDelta {
  foodDelta: number;
  waterDelta: number;
  woodDelta: number;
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
export const deriveStock = (registeredCount: number, actions: readonly StockDelta[], consumptions: readonly number[]): Stock => {
  const supply = startingSupply(registeredCount);
  let food = supply.food;
  let water = supply.water;
  let wood = 0;
  for (const a of actions) {
    food += a.foodDelta;
    water += a.waterDelta;
    wood += a.woodDelta;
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

/** survivors 人が食料と水を perPerson ずつ使うのに、足りない数。足りていれば 0。 */
export const shortage = (stock: Stock, survivors: number, perPerson = 1): { food: number; water: number } => {
  const need = survivors * perPerson;
  return { food: Math.max(0, need - stock.food), water: Math.max(0, need - stock.water) };
};

// ---- ある時点の在庫 ----

/** 1日の消費。survivors は、消費で数えた生存者数。 */
export interface Consumption {
  day: number;
  survivors: number;
}

/** 在庫を求めるのに使う記録。 */
export interface StockRecords {
  /** 一度でも登録した参加者（脱落者を含む）。持ち込み物資の人数に数える。 */
  players: readonly { joinedDay: number }[];
  actions: readonly ({ day: number } & StockDelta)[];
  consumptions: readonly Consumption[];
}

/** throughDay 日目までの登録とアクション、consumedThroughDay 日目までの消費から求めた在庫。 */
const stockAt = (records: StockRecords, throughDay: number, consumedThroughDay: number): Stock => {
  return deriveStock(
    records.players.filter((p) => p.joinedDay <= throughDay).length,
    records.actions.filter((a) => a.day <= throughDay),
    records.consumptions.filter((c) => c.day <= consumedThroughDay).map((c) => c.survivors),
  );
};

/** day 日目の朝の在庫（前の日までの記録）。 */
export const morningStock = (records: StockRecords, day: number): Stock => {
  return stockAt(records, day - 1, day - 1);
};

/** day 日目の夕方、消費前の在庫（代行を含む、その日までのアクション）。 */
export const stockBeforeConsumption = (records: StockRecords, day: number): Stock => {
  return stockAt(records, day, day - 1);
};

/** day 日目の消費後の在庫。 */
export const stockAfterConsumption = (records: StockRecords, day: number): Stock => {
  return stockAt(records, day, day);
};

/** すべての記録から求めた、今の在庫。 */
export const currentStock = (records: StockRecords): Stock => {
  return stockAt(records, Infinity, Infinity);
};
