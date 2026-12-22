/** 文言をまとめる。表示を調整するときはここを直す。 */

import { EVENING_HOUR, MORNING_HOUR } from "@/calendar";
import type { ActionKind } from "@/game/constants";
import type { Weather } from "@/game/weather";

/** 定時処理の時刻。締め切りの案内に使う。 */
export const MORNING_TIME = `${MORNING_HOUR}:00`;
export const EVENING_TIME = `${EVENING_HOUR}:00`;

/**
 * 絵文字。物資（食料、水、木材）の数は、絵文字に記号と数を続けて書く。
 * 在庫や必要な数は「🐟×5」、増えた分は「🐟+2」、減る分は「🐟-3」。
 * いかだの席と人数は「🛶 いかだの席 4」のように言葉で書く。「🛶×4」だと、いかだが4つあるように読めるため。
 */
export const ICON = {
  food: "🐟",
  water: "💧",
  wood: "🪵",
  raft: "🛶",
  sick: "🤒",
  people: "👥",
} as const;

/**
 * 本文に入れる人の呼び名。「Aさん」。
 * 表示名は利用者が自由に付けるので、& < > を実体参照にする。そのままだと <!channel> が全体へのメンションに、
 * <https://…|…> がリンクになる。plain_text（モーダルの選択肢など）では実体参照がそのまま見えるので使わない。
 */
export const san = (name: string): string => {
  return `${name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}さん`;
};

export const weatherLabel = (weather: Weather): string => {
  const water = weather.water === 0 ? "水汲みでは水が得られない" : `水汲みで ${ICON.water}+${weather.water}`;
  if (weather.hurricane) {
    return `⛈ *嵐が来る！* 夕方に出航。乗れるのは、席と ${ICON.food}×2・${ICON.water}×2 がそろった人数まで ─ ${water}`;
  }
  const name = { 0: "☀️ 快晴", 1: "🌦 小雨", 2: "🌧 雨", 3: "☔ 大雨" }[weather.water];
  return `${name} ─ ${water}`;
};

export const ACTION_LABEL: Record<ActionKind, string> = {
  fish: "🎣 釣り",
  water: "💧 水汲み",
  wood: "🪓 伐採",
};

export const woodChoiceLabel = (extra: number): string => {
  if (extra === 0) return "追加0本（安全）";
  return `追加${extra}本（咬まれる確率 ${Math.round((extra / 6) * 100)}%）`;
};

/** 本人だけに見えるメッセージ。 */
export const EPHEMERAL = {
  alreadyActed: "今日はもうアクション済みです。また明日！",
  closed: "今日のアクションの受付は終了しました。",
  sick: `${ICON.sick} ヘビに咬まれた毒が残っていて、今日はアクションできません。投票には参加できます。`,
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
  voted: (name: string) => `${san(name)}に投票しました（翌営業日の ${MORNING_TIME} まで変更できます）。`,
} as const;
