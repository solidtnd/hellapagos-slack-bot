/** 複数の投稿や画面で使う言葉。1つの画面だけで使う文言は、その画面のファイルに書く。 */

import { EVENING_HOUR, MORNING_HOUR } from "@/calendar";
import type { ActionKind } from "@/game/constants";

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

/** 人の呼び名。文字がそのまま表示される plain_text と、表のセルに使う。 */
export const plainSan = (name: string): string => `${name}さん`;

/**
 * mrkdwn の本文に入れる人の呼び名。
 * 表示名はユーザーが自由に付けるので、& < > を実体参照にする。そのままだと <!channel> が全体へのメンションに、
 * <https://…|…> がリンクになる。
 */
export const san = (name: string): string => {
  return plainSan(name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
};

export const ACTION_NAME: Record<ActionKind, string> = { fish: "釣り", water: "水汲み", wood: "伐採" };

export const ACTION_ICON: Record<ActionKind, string> = { fish: "🎣", water: "🪣", wood: "🪓" };

export const ACTION_LABEL: Record<ActionKind, string> = {
  fish: `${ACTION_ICON.fish} ${ACTION_NAME.fish}`,
  water: `${ACTION_ICON.water} ${ACTION_NAME.water}`,
  wood: `${ACTION_ICON.wood} ${ACTION_NAME.wood}`,
};
