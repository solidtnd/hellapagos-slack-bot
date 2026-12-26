/**
 * 投票ボタンと投票のモーダル。Slack のライブラリには依存せず、素のデータを受け取る。
 */

import type { Day, Game, Player } from "@/db/repository";
import type { Deps } from "@/deps";
import { isBittenOn } from "@/game/records";
import { eveningMessage } from "@/slack/blocks/evening";
import { voteModal } from "@/slack/blocks/modals";
import { EPHEMERAL } from "@/slack/messages";
import { eveningView } from "@/slack/views";
import { currentDayOf, tell } from "./common";

export interface VoteButtonInput {
  userId: string;
  value: string;
  triggerId: string;
}
export interface VoteSubmitInput {
  userId: string;
  privateMetadata: string;
  targetId: string;
}

/** 投票できるかを確かめる。だめなら本人に理由を伝えて null を返す。 */
const checkCanVote = async (deps: Deps, userId: string, encodedRef: string): Promise<{ game: Game; day: Day; voter: Player } | null> => {
  const current = await currentDayOf(deps, userId, encodedRef);
  if (!current) return null;
  const { game, day } = current;
  if (day.phase === "tallying" || day.phase === "closed") {
    await tell(deps, userId, EPHEMERAL.voteClosed);
    return null;
  }
  if (day.phase !== "vote") {
    await tell(deps, userId, EPHEMERAL.notVoting);
    return null;
  }
  const voter = await deps.repo.getPlayer(game.id, userId);
  if (!voter) {
    await tell(deps, userId, EPHEMERAL.cannotVoteUnregistered);
    return null;
  }
  if (voter.status !== "alive") {
    await tell(deps, userId, EPHEMERAL.cannotVoteEliminated);
    return null;
  }
  // その日に咬まれた人は投票できない（前の日に咬まれた人はできる）
  if (isBittenOn(voter, day.day)) {
    await tell(deps, userId, EPHEMERAL.cannotVoteSick);
    return null;
  }
  return { game, day, voter };
};

/** 投票ボタン: 自分も含めた生存者を、参加した順に並べたモーダルを開く。投票済みなら前回の投票先を初期値にする。 */
export const handleVoteButton = async (deps: Deps, input: VoteButtonInput): Promise<void> => {
  const checked = await checkCanVote(deps, input.userId, input.value);
  if (!checked) return;
  const { game, day } = checked;
  const players = await deps.repo.getPlayers(game.id);
  const candidates = players.filter((p) => p.status === "alive").map((p) => ({ userId: p.userId, name: p.displayName }));
  const current = await deps.repo.getVote(game.id, day.day, input.userId);
  await deps.slack.openModal({
    triggerId: input.triggerId,
    view: voteModal(
      { gameId: game.id, day: day.day },
      { candidates, voterId: input.userId, eliminate: day.eliminateCount!, currentTargetId: current?.targetId ?? null },
    ),
  });
};

/** 投票のモーダルの送信: 条件を確かめてから上書き保存し、夕方の投稿の「投票済み」を更新する。 */
export const handleVoteSubmit = async (deps: Deps, input: VoteSubmitInput): Promise<void> => {
  const checked = await checkCanVote(deps, input.userId, input.privateMetadata);
  if (!checked) return;
  const { game, day } = checked;

  const target = await deps.repo.getPlayer(game.id, input.targetId);
  if (target?.status !== "alive") {
    await tell(deps, input.userId, EPHEMERAL.invalidTarget);
    return;
  }
  const saved = await deps.repo.upsertVote(game.id, day.day, input.userId, input.targetId, deps.clock.now().toISOString());
  if (!saved) {
    await tell(deps, input.userId, EPHEMERAL.voteClosed);
    return;
  }
  await tell(deps, input.userId, EPHEMERAL.voted(target.displayName));

  // 「投票済み k / m人」を DB から作り直して更新する
  if (day.eveningTs) {
    const [records, votes, latestDay] = await Promise.all([
      deps.repo.loadRecords(game.id),
      deps.repo.getVotes(game.id, day.day),
      deps.repo.getDay(game.id, day.day),
    ]);
    if (records && latestDay) {
      await deps.slack.update({ channel: deps.channelId, ts: day.eveningTs, ...eveningMessage(eveningView(records, latestDay, votes)) });
    }
  }
};
