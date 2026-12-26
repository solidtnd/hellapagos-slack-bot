/** ゲームの固定の数値。設定で変えられるようにはしない。 */

/** 1ゲームの日数。嵐は必ず7〜12日目のどこかで来る。 */
export const GAME_DAYS = 12;

/** 途中参加できる最後の日。 */
export const LAST_JOIN_DAY = 6;

/** 嵐が来うる最初の日。 */
export const FIRST_HURRICANE_DAY = 7;

/** 参加者が1人登録されるたびに持ち込む物資。 */
export const SUPPLY_PER_PLAYER = { food: 2, water: 2 } as const;

/** いかだの1席に必要な木材。 */
export const WOOD_PER_SEAT = 6;

/** 伐採で追加に挑戦できる最大の数。 */
export const MAX_WOOD_EXTRA = 5;

export type ActionKind = "fish" | "water" | "wood";
export const ACTION_KINDS: readonly ActionKind[] = ["fish", "water", "wood"];
export type WoodExtra = 0 | 1 | 2 | 3 | 4 | 5;
