/** ゲームの固定の数値。設定で変えられるようにはしない。 */

/** 1ゲームの日数。嵐は、FIRST_HURRICANE_DAY からこの日までのどこかで必ず来る。 */
export const GAME_DAYS = 12;

/** 途中参加できる最後の日。 */
export const LAST_JOIN_DAY = 6;

/** 嵐が来うる最初の日。途中参加できるのは、その前の日まで。 */
export const FIRST_HURRICANE_DAY = LAST_JOIN_DAY + 1;

/** 参加者が1人登録されるたびに持ち込む物資。 */
export const SUPPLY_PER_PLAYER = { food: 2, water: 2 } as const;

/** 航海に1人が使う水と食料。その日の消費の分も含む。 */
export const VOYAGE_SUPPLY = 2;

/** いかだの1席に必要な木材。 */
export const WOOD_PER_SEAT = 6;

/** 伐採で追加に挑戦できる最大の数。 */
export const MAX_WOOD_EXTRA = 5;

/** 伐採でヘビに咬まれる確率の分母。追加 k に挑戦すると、k / BITE_ODDS の確率で咬まれる。 */
export const BITE_ODDS = 6;

export type ActionKind = "fish" | "water" | "wood";
export const ACTION_KINDS: readonly ActionKind[] = ["fish", "water", "wood"];
export type WoodExtra = 0 | 1 | 2 | 3 | 4 | 5;
