/**
 * DB の記録から、投稿の表示に使う値を組み立てる純粋関数。
 * 夕方の投稿などを、いつ作り直しても同じ内容になるように、DB から読める情報だけを使う。
 */

import type { Day, GameRecords, Player, VoteRecord } from "@/db/repository";
import {
  currentStock,
  eligibleVoters,
  isSickOn,
  morningStock,
  stockAfterConsumption,
  stockBeforeConsumption,
  survivorsOnDay,
  validVotes,
} from "@/game/records";
import { tallyVotes } from "@/game/vote";
import type { EveningResult, EveningView } from "./blocks/evening";
import type { MorningView } from "./blocks/morning";
import type { GameResultView, VoteResultView } from "./blocks/result";

/** before 日目より前に脱落した人の一覧。脱落した日の順。before を省くと全員。 */
const eliminatedList = (players: readonly Player[], before = Infinity): { name: string; day: number }[] => {
  return players
    .filter((p) => p.status === "eliminated" && p.eliminatedDay! < before)
    .map((p) => ({ name: p.displayName, day: p.eliminatedDay! }))
    .sort((a, b) => a.day - b.day);
};

/**
 * 朝の投稿の値。名簿はその日の朝の時点のもの（今の status ではない）。
 * 夕方や締め切りで投稿を書き換えても、その日の朝にいた人をそのまま載せる。
 * ただし、その日に流れ着いた人は名簿に加え、在庫はその日のアクションまでを含めた今の数にする。
 * その日の代行は在庫に含めない。代行の分は夕方の投稿にまとめて出し、朝の投稿はスレッドの結果と数を合わせる。
 */
export const morningView = (records: GameRecords, day: number, open: boolean): MorningView => {
  const { game, players } = records;
  const alive = survivorsOnDay(players, day);
  const canAct = alive.filter((p) => !isSickOn(p, day));
  const actedIds = new Set(records.actions.filter((a) => a.day === day && !a.isAuto).map((a) => a.userId));
  return {
    gameId: game.id,
    day,
    weather: game.weather[day - 1]!,
    morningStock: morningStock(records, day),
    stock: stockBeforeConsumption({ ...records, actions: records.actions.filter((a) => !(a.day === day && a.isAuto)) }, day),
    alive: alive.map((p) => ({ name: p.displayName, sick: isSickOn(p, day) })),
    eliminated: eliminatedList(players, day),
    canAct: canAct.length,
    acted: canAct.filter((p) => actedIds.has(p.userId)).length,
    open,
  };
};

const eveningResult = (records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): EveningResult => {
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
};

/** 夕方の投稿の値。dayRow は判定の済んだ日（phase が vote、tallying、closed）。 */
export const eveningView = (records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): EveningView => {
  const names = new Map(records.players.map((p) => [p.userId, p.displayName]));
  return {
    gameId: records.game.id,
    day: dayRow.day,
    autoActions: records.actions
      .filter((a) => a.day === dayRow.day && a.isAuto)
      .map((a) => ({ name: names.get(a.userId) ?? a.userId, kind: a.kind, food: a.foodDelta, water: a.waterDelta, wood: a.woodDelta })),
    result: eveningResult(records, dayRow, votes),
  };
};

/** 投票の結果の値。集計の済んだ日に使う。票数は votes から数え直す（DB に得票数は保存しない）。 */
export const voteResultView = (records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): VoteResultView => {
  const day = dayRow.day;
  const candidates = survivorsOnDay(records.players, day);
  // 得票数を数えるだけなので、乱数は使わない（eliminate = 0）。
  const { counts, noVotes } = tallyVotes(
    candidates.map((p) => p.userId),
    validVotes(records.players, day, votes),
    0,
    { int: () => 0 },
  );
  const eliminatedIds = new Set(candidates.filter((p) => p.status === "eliminated" && p.eliminatedDay === day).map((p) => p.userId));
  const eliminatedCounts = [...eliminatedIds].map((id) => counts.get(id) ?? 0);
  const survivorCounts = candidates.filter((p) => !eliminatedIds.has(p.userId)).map((p) => counts.get(p.userId) ?? 0);
  const tieBroken =
    eliminatedCounts.length > 0 && survivorCounts.length > 0 && Math.min(...eliminatedCounts) === Math.max(...survivorCounts);
  return {
    gameId: records.game.id,
    day,
    rows: candidates
      .map((p) => ({ name: p.displayName, count: counts.get(p.userId) ?? 0, eliminated: eliminatedIds.has(p.userId) }))
      .sort((a, b) => b.count - a.count),
    tieBroken: !noVotes && tieBroken,
    noVotes,
  };
};

export const gameResultView = (records: GameRecords): GameResultView => {
  const { game, players } = records;
  return {
    gameId: game.id,
    outcome: game.outcome ?? "all_dead",
    days: game.currentDay,
    rafts: currentStock(records).rafts,
    escaped: players.filter((p) => p.status === "escaped").map((p) => p.displayName),
    eliminated: eliminatedList(players),
  };
};
