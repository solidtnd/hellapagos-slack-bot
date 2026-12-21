/** ボタンとモーダルの ID、ボタンの value とモーダルの private_metadata の形。 */

export const ACTION_IDS = {
  fish: "action_fish",
  water: "action_water",
  wood: "action_wood",
  vote: "vote_open",
} as const;

export const MODAL_IDS = {
  wood: "wood_modal",
  vote: "vote_modal",
} as const;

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

/** 読めない値は null（古い形式や改ざん）。 */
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
