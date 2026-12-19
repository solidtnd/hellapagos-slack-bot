/** 文言をまとめる。表示を調整するときはここを直す。 */

import { EVENING_HOUR, MORNING_HOUR } from "../calendar";
import type { ActionKind } from "../game/constants";
import type { Weather } from "../game/weather";

/** 定時処理の時刻。締め切りの案内に使う。 */
export const MORNING_TIME = `${MORNING_HOUR}:00`;
export const EVENING_TIME = `${EVENING_HOUR}:00`;

export const ICON = {
  food: "🍖",
  water: "💧",
  wood: "🪵",
  raft: "🛶",
  sick: "🤒",
  people: "👥",
} as const;

export function weatherLabel(weather: Weather): string {
  const water = weather.water === 0 ? "水汲みでは水が得られない" : `水汲みで ${ICON.water}+${weather.water}`;
  if (weather.hurricane) {
    return `⛈ *嵐が来る！* 夕方に出航。乗れるのは、席と ${ICON.food}×2・${ICON.water}×2 がそろった人数まで ─ ${water}`;
  }
  const name = { 0: "☀️ 快晴", 1: "🌤 晴れ時々くもり", 2: "🌦 にわか雨", 3: "🌧 雨" }[weather.water];
  return `${name} ─ ${water}`;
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
  sick: `${ICON.sick} ヘビに咬まれた毒が残っていて、今日は行動できません。投票には参加できます。`,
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
  voted: (name: string) => `${name}さんに投票しました（翌営業日の ${MORNING_TIME} まで変更できます）。`,
} as const;
