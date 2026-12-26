/**
 * ゲームの記録（参加者、アクション、消費、票）から、ある日の時点の状態を求めるルール。
 * 記録を数値で上書きしないので、在庫や生存者は、いつ求めても同じ記録からは同じ結果になる。
 * DB の型には依存せず、判定に使う項目だけを受け取る。
 */

import { deriveStock, type ActionDelta, type Stock } from "./state";
import type { Vote } from "./vote";

export type PlayerStatus = "alive" | "eliminated" | "escaped";
export type GameOutcome = "escaped" | "all_dead" | "hurricane_lost" | "no_players";

/** 判定に使う参加者の項目。 */
export interface PlayerFacts {
  userId: string;
  /** 参加した日。 */
  joinedDay: number;
  status: PlayerStatus;
  /** 脱落した日。脱落していなければ null。 */
  eliminatedDay: number | null;
  /** 咬まれた日の一覧（アクションの記録から求める）。 */
  bittenDays: readonly number[];
}

/** 在庫を求めるのに使う記録。 */
export interface StockRecords {
  /** 一度でも登録した参加者（脱落者を含む）。持ち込み物資の人数に数える。 */
  players: readonly { joinedDay: number }[];
  actions: readonly { day: number; foodDelta: number; waterDelta: number; woodDelta: number }[];
  /** 各日の消費で数えた生存者数。 */
  consumptions: readonly { day: number; survivors: number }[];
}

export const toDelta = (a: { foodDelta: number; waterDelta: number; woodDelta: number }): ActionDelta => {
  return { food: a.foodDelta, water: a.waterDelta, wood: a.woodDelta };
};

/** throughDay 日目までの登録とアクション、consumedThroughDay 日目までの消費から求めた在庫。 */
const stockAt = (records: StockRecords, throughDay: number, consumedThroughDay: number): Stock => {
  return deriveStock(
    records.players.filter((p) => p.joinedDay <= throughDay).length,
    records.actions.filter((a) => a.day <= throughDay).map(toDelta),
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

/** day 日目の夕方の時点で生存していた参加者（その日の投票で脱落した人と、脱出した人を含む）。 */
export const survivorsOnDay = <P extends PlayerFacts>(players: readonly P[], day: number): P[] => {
  return players.filter((p) => p.joinedDay <= day && !(p.status === "eliminated" && p.eliminatedDay !== null && p.eliminatedDay < day));
};

/** day 日目にアクションできない病気の参加者か。前の日に咬まれた人は、その日はアクションできない。 */
export const isSickOn = (player: PlayerFacts, day: number): boolean => {
  return player.bittenDays.includes(day - 1);
};

/** day 日目に咬まれた参加者か。その日の投票はできない。 */
export const isBittenOn = (player: PlayerFacts, day: number): boolean => {
  return player.bittenDays.includes(day);
};

/** day 日目に投票できる人: その日の夕方の生存者のうち、その日に咬まれていない人。 */
export const eligibleVoters = <P extends PlayerFacts>(players: readonly P[], day: number): P[] => {
  return survivorsOnDay(players, day).filter((p) => !isBittenOn(p, day));
};

/**
 * day 日目の投票のうち、数える票: 投票できる人から、その日の生存者（自分も含む）への票。
 * 集計の前でも後でも、同じ票を返す。
 */
export const validVotes = (
  players: readonly PlayerFacts[],
  day: number,
  votes: readonly { voterId: string; targetId: string }[],
): Vote[] => {
  const voterIds = new Set(eligibleVoters(players, day).map((p) => p.userId));
  const targetIds = new Set(survivorsOnDay(players, day).map((p) => p.userId));
  return votes.filter((v) => voterIds.has(v.voterId) && targetIds.has(v.targetId)).map((v) => ({ voter: v.voterId, target: v.targetId }));
};
