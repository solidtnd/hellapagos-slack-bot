/** ボタンやモーダルへの返事。本人だけに見えるメッセージで伝える。 */

import type { Deps } from "@/deps";
import { LAST_JOIN_DAY } from "@/game/constants";
import { ICON, MORNING_TIME, san } from "@/slack/wording";

export const EPHEMERAL = {
  alreadyActed: "今日はもうアクション済みです。また次の営業日に！",
  closed: "今日のアクションの受付は終了しました。",
  sick: `${ICON.sick} ヘビに咬まれた毒が残っていて、今日はアクションできません。投票には参加できます。`,
  eliminated: "あなたはこのゲームから脱落しています。次のゲームから参加できます。",
  escaped: "あなたはもう島を脱出しています。",
  lateJoin: `途中参加は${LAST_JOIN_DAY}日目までです。次のゲームから参加してください。`,
  stale: "この投稿は終了しています。最新の投稿のボタンを使ってください。",
  noGame: "いま進行中のゲームはありません。",
  notVoting: "今は投票の受付中ではありません。",
  voteClosed: "投票は締め切られました。",
  cannotVoteUnregistered: "このゲームに参加していないので、投票できません。",
  cannotVoteEliminated: "脱落した人は投票できません。",
  cannotVoteSick: `${ICON.sick} 今日ヘビに咬まれたので、今日の投票には参加できません。`,
  invalidTarget: "その人には投票できません。もう一度選んでください。",
  voted: (name: string) => `${san(name)}に投票しました（翌営業日の ${MORNING_TIME} まで変更できます）。`,
} as const;

/** 本人だけに見えるメッセージを送る。 */
export const tell = async (deps: Deps, userId: string, text: string): Promise<void> => {
  await deps.slack.postEphemeral({ channel: deps.channelId, user: userId, text });
};
