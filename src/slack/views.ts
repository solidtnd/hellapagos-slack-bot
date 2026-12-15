/**
 * DB の記録から、投稿の表示に使う値を組み立てる純粋関数。
 * 夕方の投稿などを、いつ作り直しても同じ内容になるように、DB から読める情報だけを使う。
 */

import type { Day, GameRecords, Player, VoteRecord } from "../db/repository";
import { deriveStock, type ActionDelta, type Stock } from "../game/state";
import { tallyVotes, type Vote } from "../game/vote";
import type { EveningResult, EveningView } from "./blocks/evening";
import type { MorningView } from "./blocks/morning";
import type { GameResultView, VoteResultView } from "./blocks/result";

export function toDelta(a: { foodDelta: number; waterDelta: number; woodDelta: number }): ActionDelta {
  return { food: a.foodDelta, water: a.waterDelta, wood: a.woodDelta };
}

/** throughDay 日目までの登録とアクション、consumedThroughDay 日目までの消費から求めた在庫。 */
function stockAt(records: GameRecords, throughDay: number, consumedThroughDay: number): Stock {
  return deriveStock(
    records.players.filter((p) => p.joinedDay <= throughDay).length,
    records.actions.filter((a) => a.day <= throughDay).map(toDelta),
    records.consumptions.filter((c) => c.day <= consumedThroughDay).map((c) => c.survivors),
  );
}

/** day 日目の朝の在庫（前の日までの記録）。 */
export function morningStock(records: GameRecords, day: number): Stock {
  return stockAt(records, day - 1, day - 1);
}

/** day 日目の夕方、消費前の在庫（代行を含む、その日までのアクション）。 */
export function stockBeforeConsumption(records: GameRecords, day: number): Stock {
  return stockAt(records, day, day - 1);
}

/** day 日目の消費後の在庫。 */
export function stockAfterConsumption(records: GameRecords, day: number): Stock {
  return stockAt(records, day, day);
}

/** すべての記録から求めた、今の在庫。 */
export function currentStock(records: GameRecords): Stock {
  return stockAt(records, Infinity, Infinity);
}

/** day 日目の夕方の時点で生存していた住人（その日の投票で脱落した人と、脱出した人を含む）。 */
export function survivorsOnDay(players: readonly Player[], day: number): Player[] {
  return players.filter(
    (p) => p.joinedDay <= day && !(p.status === "eliminated" && p.eliminatedDay !== null && p.eliminatedDay < day),
  );
}

/** day 日目に行動できない病気の住人か。前の日に咬まれた人は、その日は行動できない。 */
export function isSickOn(player: Player, day: number): boolean {
  return player.sickDay === day - 1;
}

/** day 日目に投票できる人: その日の夕方の生存者のうち、その日に咬まれていない人。 */
export function eligibleVoters(players: readonly Player[], day: number): Player[] {
  return survivorsOnDay(players, day).filter((p) => p.sickDay !== day);
}

/**
 * day 日目の投票のうち、数える票: 投票できる人から、その日の生存者のうち自分以外への票。
 * 集計の前でも後でも、同じ票を返す。
 */
export function validVotes(players: readonly Player[], day: number, votes: readonly VoteRecord[]): Vote[] {
  const voterIds = new Set(eligibleVoters(players, day).map((p) => p.userId));
  const targetIds = new Set(survivorsOnDay(players, day).map((p) => p.userId));
  return votes
    .filter((v) => voterIds.has(v.voterId) && targetIds.has(v.targetId) && v.voterId !== v.targetId)
    .map((v) => ({ voter: v.voterId, target: v.targetId }));
}

/** before 日目より前に脱落した人の一覧。脱落した日の順。before を省くと全員。 */
function eliminatedList(players: readonly Player[], before = Infinity): { name: string; day: number }[] {
  return players
    .filter((p) => p.status === "eliminated" && p.eliminatedDay! < before)
    .map((p) => ({ name: p.displayName, day: p.eliminatedDay! }))
    .sort((a, b) => a.day - b.day);
}

/**
 * 朝の投稿の値。名簿はその日の朝の時点のもの（今の status ではない）。
 * 夕方や締め切りで投稿を書き換えても、その日の朝にいた人をそのまま載せる。
 */
export function morningView(records: GameRecords, day: number, open: boolean): MorningView {
  const { game, players } = records;
  return {
    gameId: game.id,
    day,
    weather: game.weather[day - 1]!,
    stock: morningStock(records, day),
    alive: survivorsOnDay(players, day).map((p) => ({ name: p.displayName, sick: isSickOn(p, day) })),
    eliminated: eliminatedList(players, day),
    open,
  };
}

function eveningResult(records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): EveningResult {
  const { game, players } = records;
  const day = dayRow.day;
  const survivors = survivorsOnDay(players, day);
  const stockBefore = stockBeforeConsumption(records, day);
  const consumption = records.consumptions.find((c) => c.day === day);
  const endedToday = game.status === "finished" && game.currentDay === day;

  if (dayRow.voteKind !== null && dayRow.eliminateCount !== null) {
    const eligible = eligibleVoters(players, day);
    const eligibleIds = new Set(eligible.map((p) => p.userId));
    return {
      type: "vote",
      kind: dayRow.voteKind,
      eliminate: dayRow.eliminateCount,
      survivors: survivors.length,
      stock: stockBefore,
      voted: votes.filter((v) => eligibleIds.has(v.voterId)).length,
      eligible: eligible.length,
      open: dayRow.phase === "vote",
    };
  }
  if (consumption) {
    const stockAfter = stockAfterConsumption(records, day);
    const escaped = endedToday && game.outcome === "escaped";
    if (escaped && game.weather[day - 1]?.hurricane) {
      return { type: "escape", survivors: consumption.survivors, stockAfter };
    }
    return { type: "consume", survivors: consumption.survivors, stockAfter, escaped };
  }
  if (endedToday && game.outcome === "no_players") return { type: "no_players" };
  if (endedToday && game.outcome === "all_dead") return { type: "all_dead", survivors: survivors.length, stock: stockBefore };
  if (endedToday && game.outcome === "hurricane_lost") {
    return { type: "hurricane_lost", survivors: survivors.length, stock: stockBefore };
  }
  return { type: "waiting" };
}

/** 夕方の投稿の値。dayRow は判定の済んだ日（phase が vote、tallying、closed）。 */
export function eveningView(records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): EveningView {
  const names = new Map(records.players.map((p) => [p.userId, p.displayName]));
  return {
    gameId: records.game.id,
    day: dayRow.day,
    autoActions: records.actions
      .filter((a) => a.day === dayRow.day && a.isAuto)
      .map((a) => ({ name: names.get(a.userId) ?? a.userId, kind: a.kind, food: a.foodDelta, water: a.waterDelta, wood: a.woodDelta })),
    result: eveningResult(records, dayRow, votes),
  };
}

/** 投票の結果の値。集計の済んだ日に使う。票数は votes から数え直す（DB に得票数は保存しない）。 */
export function voteResultView(records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): VoteResultView {
  const day = dayRow.day;
  const candidates = survivorsOnDay(records.players, day);
  // 得票数を数えるだけなので、乱数は使わない（eliminate = 0）。
  const { counts, noVotes } = tallyVotes(
    candidates.map((p) => p.userId),
    validVotes(records.players, day, votes),
    0,
    { int: () => 0 },
  );
  const eliminatedIds = new Set(
    candidates.filter((p) => p.status === "eliminated" && p.eliminatedDay === day).map((p) => p.userId),
  );
  const eliminatedCounts = [...eliminatedIds].map((id) => counts.get(id) ?? 0);
  const survivorCounts = candidates.filter((p) => !eliminatedIds.has(p.userId)).map((p) => counts.get(p.userId) ?? 0);
  const tieBroken =
    eliminatedCounts.length > 0 && survivorCounts.length > 0 && Math.min(...eliminatedCounts) === Math.max(...survivorCounts);
  return {
    gameId: records.game.id,
    day,
    kind: dayRow.voteKind ?? "shortage",
    rows: candidates
      .map((p) => ({ name: p.displayName, count: counts.get(p.userId) ?? 0, eliminated: eliminatedIds.has(p.userId) }))
      .sort((a, b) => b.count - a.count),
    tieBroken: !noVotes && tieBroken,
    noVotes,
  };
}

export function gameResultView(records: GameRecords): GameResultView {
  const { game, players } = records;
  return {
    gameId: game.id,
    outcome: game.outcome ?? "all_dead",
    days: game.currentDay,
    rafts: currentStock(records).rafts,
    escaped: players.filter((p) => p.status === "escaped").map((p) => p.displayName),
    eliminated: eliminatedList(players),
  };
}
