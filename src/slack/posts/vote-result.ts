/** 投票の結果の投稿。 */

import type { Day, GameRecords, VoteRecord } from "@/db/records";
import { survivorsOnDay } from "@/game/players";
import { countVotes, validVotes } from "@/game/vote";
import { context, header, section } from "@/slack/blocks";
import type { Block, Message } from "@/slack/port";
import { san } from "@/slack/wording";
import { names, postTitle } from "./parts";

interface VoteResultView {
  gameId: number;
  day: number;
  /** その日の生存者全員。得票の多い順。 */
  rows: { name: string; count: number; eliminated: boolean }[];
  tieBroken: boolean;
  noVotes: boolean;
}

/** 投票の結果の値。集計の済んだ日に使う。票数は votes から数え直す（DB に得票数は保存しない）。 */
export const voteResultView = (records: GameRecords, dayRow: Day, votes: readonly VoteRecord[]): VoteResultView => {
  const day = dayRow.day;
  const candidates = survivorsOnDay(records.players, day);
  const { counts, noVotes } = countVotes(
    candidates.map((p) => p.userId),
    validVotes(records.players, day, votes),
  );
  const eliminatedIds = new Set(candidates.filter((p) => p.status === "eliminated" && p.eliminatedDay === day).map((p) => p.userId));
  const eliminatedCounts = [...eliminatedIds].map((id) => counts.get(id)!);
  const survivorCounts = candidates.filter((p) => !eliminatedIds.has(p.userId)).map((p) => counts.get(p.userId)!);
  const tieBroken =
    eliminatedCounts.length > 0 && survivorCounts.length > 0 && Math.min(...eliminatedCounts) === Math.max(...survivorCounts);
  return {
    gameId: records.game.id,
    day,
    rows: candidates
      .map((p) => ({ name: p.displayName, count: counts.get(p.userId)!, eliminated: eliminatedIds.has(p.userId) }))
      .sort((a, b) => b.count - a.count),
    tieBroken: !noVotes && tieBroken,
    noVotes,
  };
};

/** 投票の結果。誰が誰に投票したかは出さない。 */
export const voteResultMessage = (view: VoteResultView): Message => {
  const shown = view.rows.filter((r) => r.count > 0 || r.eliminated);
  const lines = shown.map((r) => `${r.eliminated ? "❌" : "　"} ${san(r.name)} ${r.count}票`);
  const title = postTitle(view.gameId, `${view.day}日目の投票の結果`);
  const blocks: Block[] = [
    header(title),
    section(lines.length > 0 ? lines.join("\n") : "（票はなかった）"),
    section(`${names(view.rows.filter((r) => r.eliminated).map((r) => r.name))}が犠牲になった。`),
  ];
  if (view.noVotes) blocks.push(context("誰も投票しなかったので、bot が全員の中から抽選で選んだ。"));
  else if (view.tieBroken) blocks.push(context("同票だったので、bot が抽選で決めた。"));
  return { text: title, blocks };
};
