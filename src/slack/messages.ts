/** 文言をまとめる。表示を調整するときはここを直す。 */

import type { ActionKind } from "../game/constants";
import type { Weather } from "../game/weather";

export const ICON = {
  food: "🍖",
  water: "💧",
  wood: "🪵",
  raft: "🛶",
  sick: "🤒",
} as const;

export function weatherLabel(weather: Weather): string {
  if (weather.hurricane) return "⛈ 嵐が来た！今日の終わりに出航しなければ全員敗北";
  switch (weather.water) {
    case 0:
      return "☀️ 快晴（水汲みでは何も得られない）";
    case 1:
      return `🌤 晴れ時々くもり（水汲みで ${ICON.water}+1）`;
    case 2:
      return `🌦 にわか雨（水汲みで ${ICON.water}+2）`;
    case 3:
      return `🌧 雨（水汲みで ${ICON.water}+3）`;
  }
}

export const ACTION_LABEL: Record<ActionKind, string> = {
  fish: "🎣 釣り",
  water: "💧 水汲み",
  wood: "🪓 伐採",
};

export function woodChoiceLabel(extra: number): string {
  if (extra === 0) return "追加0本（安全）";
  return `追加${extra}本（咬まれる確率 ${Math.round((extra / 6) * 100)}%）`;
}

/** 本人だけに見えるメッセージ。 */
export const EPHEMERAL = {
  alreadyActed: "今日はもう行動済みです。また明日！",
  closed: "今日のアクションの受付は終了しました。",
  sick: `${ICON.sick} ヘビに咬まれた毒が残っていて、今日は行動できません。明日の投票には参加できます。`,
  eliminated: "あなたはこのゲームから脱落しています。次のゲームから参加できます。",
  escaped: "あなたはもう島を脱出しています。",
  lateJoin: "途中参加は6日目までです。次のゲームから参加してください。",
  stale: "この投稿は終了しています。最新の投稿のボタンを使ってください。",
  noGame: "いま進行中のゲームはありません。",
  notVoting: "今は投票の受付中ではありません。",
  voteClosed: "投票は締め切られました。",
  cannotVoteUnregistered: "このゲームに参加していないので、投票できません。",
  cannotVoteEliminated: "脱落した人は投票できません。",
  cannotVoteSick: `${ICON.sick} 今日ヘビに咬まれたので、今日の投票には参加できません。`,
  invalidTarget: "その人には投票できません。もう一度選んでください。",
  voted: (name: string) => `${name}さんに投票しました（翌営業日の 9:00 まで変更できます）。`,
} as const;
