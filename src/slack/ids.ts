/** ボタンとモーダルの ID、ボタンの value とモーダルの private_metadata の形。 */

export const ACTION_IDS = {
  fish: "action_fish",
  water: "action_water",
  wood: "action_wood",
  vote: "vote_open",
  homeHelp: "home_help",
} as const;

export const MODAL_IDS = {
  wood: "wood_modal",
  vote: "vote_modal",
  homeHelp: "home_help_modal",
} as const;

/** App Home の画面。切り替えボタンの value にも、並べる順にも使う。 */
export const HOME_SCREENS = ["summary", "ranking", "me", "trends", "games"] as const;
export type HomeScreen = (typeof HOME_SCREENS)[number];

/** 切り替えボタンの action_id。同じブロックの中では重ねられないので、画面ごとに変える。 */
export const homeActionId = (screen: HomeScreen): string => {
  return `home_${screen}`;
};

/** モーダルの入力の block_id と action_id。 */
export const INPUT_IDS = {
  woodExtra: { block: "wood_extra", action: "extra" },
  voteTarget: { block: "vote_target", action: "target" },
} as const;

/** ボタンとモーダルが属するゲームと日。現在の日と違えば、古い投稿として受け付けない。 */
export interface DayRef {
  gameId: number;
  day: number;
}

export const encodeDayRef = (ref: DayRef): string => {
  return JSON.stringify({ g: ref.gameId, d: ref.day });
};

/** 値は外から届くので、どんな値でも例外にせず、読めなければ null を返す。 */
export const decodeDayRef = (value: string | undefined | null): DayRef | null => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { g?: unknown; d?: unknown };
    if (Number.isInteger(parsed.g) && Number.isInteger(parsed.d)) {
      return { gameId: parsed.g as number, day: parsed.d as number };
    }
  } catch {
    // 下で null を返す
  }
  return null;
};
