/** 文言をまとめる。表示を調整するときはここを直す。 */

import { EVENING_HOUR, MORNING_HOUR } from "@/calendar";
import type { ActionKind } from "@/game/constants";
import { SURVIVAL_MIN_JOINED, type GameStats, type TitleKey } from "@/game/stats";
import type { Weather } from "@/game/weather";
import type { HomeScreen } from "./ids";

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

export const ACTION_NAME: Record<ActionKind, string> = { fish: "釣り", water: "水汲み", wood: "伐採" };

export const ACTION_LABEL: Record<ActionKind, string> = {
  fish: `🎣 ${ACTION_NAME.fish}`,
  water: `🪣 ${ACTION_NAME.water}`,
  wood: `🪓 ${ACTION_NAME.wood}`,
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

// ---- App Home の記録ページ ----

export const HOME_SCREEN_LABEL: Record<HomeScreen, string> = {
  summary: "みんなの記録",
  ranking: "ランキング・称号",
  me: "あなたの記録",
  trends: "傾向",
  games: "過去のゲーム",
};

export const OUTCOME_LABEL: Record<GameStats["outcome"], string> = {
  escaped: `${ICON.raft} 脱出`,
  all_dead: "💀 全滅",
  hurricane_lost: "⛈ 嵐で全員敗北",
  no_players: "参加者なし",
};

export const RANKING_LABEL = { survival: "🏖 生存率ランキング", luck: "🍀 強運ランキング" } as const;

export const RANKING_HELP: Record<keyof typeof RANKING_LABEL, string> = {
  survival: `脱出した回数 ÷ 参加した回数。${SURVIVAL_MIN_JOINED}回以上参加した人が対象で、同じ率なら参加の多い人が上。`,
  luck: "伐採でヘビに咬まれた回数が、確率どおりの場合よりどれだけ少ないか。「+1」なら1回少ない。",
};

/** 称号の記録の範囲。 */
export type TitleScope = "game" | "total";

export const TITLE_SCOPE_LABEL: Record<TitleScope, string> = { game: "🏅 称号（1ゲームの記録）", total: "🏅 称号（通算の記録）" };

/** 称号。並べる順に書く。record は記録の書き方、scope は「1ゲームの記録」か「通算の記録」か、help は説明のモーダルに出す説明。 */
export const TITLES: readonly { key: TitleKey; scope: TitleScope; label: string; record: (value: number) => string; help: string }[] = [
  { key: "fishing", scope: "game", label: "🎣 釣り名人", record: (n) => `食料${n}`, help: "1ゲームで集めた食料が一番多い人。" },
  { key: "water", scope: "game", label: "🪣 水汲み名人", record: (n) => `水${n}`, help: "1ゲームで集めた水が一番多い人。" },
  { key: "wood", scope: "game", label: "🪓 きこり", record: (n) => `木材${n}`, help: "1ゲームで集めた木材が一番多い人。" },
  { key: "escaped", scope: "total", label: "🛶 脱出王", record: (n) => `${n}回`, help: "島を脱出した回数が一番多い人。" },
  { key: "joined", scope: "total", label: "🏝 島の常連", record: (n) => `${n}回`, help: "ゲームに参加した回数が一番多い人。" },
  { key: "bitten", scope: "total", label: "🐍 ヘビの友", record: (n) => `${n}回`, help: "ヘビに咬まれた回数が一番多い人。" },
  { key: "votedOut", scope: "total", label: "🗳 尊い犠牲", record: (n) => `${n}回`, help: "投票で脱落した回数が一番多い人。" },
  { key: "bigWins", scope: "total", label: "💰 一攫千金", record: (n) => `${n}回`, help: "伐採で追加5本に成功した回数が一番多い人。" },
  {
    key: "closestCall",
    scope: "game",
    label: "😇 九死に一生",
    record: (n) => `${n}票`,
    help: "脱落しなかった投票で、一番多くの票を集めた人。1回の投票の得票数で比べる。",
  },
  { key: "firstActs", scope: "total", label: "🌅 一番乗り", record: (n) => `${n}回`, help: "その日最初にアクションした回数が一番多い人。" },
];

export const HOME_TEXT = {
  join: (channelId: string) => `参加はこちらから：<#${channelId}>`,
  noGames: "まだ記録はありません。最初のゲームが終わると、ここに記録が載ります。",
  noMyRecord: "あなたの記録はまだありません。参加したゲームが終わると、ここに載ります。",
  nobody: "まだいない",
  notYet: "まだない",
  noTrend: "まだ記録がない",
  help: "ランキングと称号の説明を見る",
  helpScope: "どれも終わったゲームの記録です。bot が代行したアクションは数えません（参加と脱出の回数には入ります）。",
} as const;
