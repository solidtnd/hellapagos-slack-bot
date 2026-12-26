/**
 * 参加者の記録から、ある日の時点の状態（生存、病気、投票できるか）を求めるルール。
 * DB の型には依存せず、判定に使う項目だけを受け取る。
 */

export type PlayerStatus = "alive" | "eliminated" | "escaped";

/** 判定に使う参加者の項目。 */
export interface PlayerFacts {
  userId: string;
  /** 参加した日。 */
  joinedDay: number;
  status: PlayerStatus;
  /** 脱落した日。脱落していなければ null。 */
  eliminatedDay: number | null;
  /** 咬まれた日の一覧（アクションの記録から求める）。 */
  bittenDays: readonly number[];
}

/** day 日目の夕方の時点で生存していた参加者（その日の投票で脱落した人と、脱出した人を含む）。 */
export const survivorsOnDay = <P extends PlayerFacts>(players: readonly P[], day: number): P[] => {
  return players.filter((p) => p.joinedDay <= day && !(p.status === "eliminated" && p.eliminatedDay !== null && p.eliminatedDay < day));
};

/** day 日目にアクションできない病気の参加者か。前の日に咬まれた人は、その日はアクションできない。 */
export const isSickOn = (player: PlayerFacts, day: number): boolean => {
  return player.bittenDays.includes(day - 1);
};

/** day 日目に咬まれた参加者か。その日の投票はできない。 */
const isBittenOn = (player: PlayerFacts, day: number): boolean => {
  return player.bittenDays.includes(day);
};

/** 登録済みの参加者が、day 日目にアクションできない理由。できるなら null。 */
export const whyCannotAct = (player: PlayerFacts, day: number, hasActed: boolean): "eliminated" | "escaped" | "sick" | "acted" | null => {
  if (player.status !== "alive") return player.status;
  if (isSickOn(player, day)) return "sick";
  return hasActed ? "acted" : null;
};

/** 登録済みの参加者が、今日（day 日目）の投票の受付中に投票できない理由。できるなら null。前の日に咬まれた人は投票できる。 */
export const whyCannotVote = (player: PlayerFacts, day: number): "eliminated" | "escaped" | "bitten" | null => {
  if (player.status !== "alive") return player.status;
  return isBittenOn(player, day) ? "bitten" : null;
};

/** day 日目に投票できる人: その日の夕方の生存者のうち、その日に咬まれていない人。 */
export const eligibleVoters = <P extends PlayerFacts>(players: readonly P[], day: number): P[] => {
  return survivorsOnDay(players, day).filter((p) => !isBittenOn(p, day));
};
