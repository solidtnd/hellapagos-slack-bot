import { ICON } from "../messages";

/** スレッドへの書き込み。 */

export function joinedText(name: string, food: number, water: number): string {
  return `${ICON.raft} ${name}さんが島に流れ着いた！（${ICON.food}+${food} ${ICON.water}+${water}）`;
}

export function fishText(name: string, food: number): string {
  return `🎣 ${name}さんは釣りで ${ICON.food}+${food}`;
}

export function waterText(name: string, water: number): string {
  return water === 0 ? `💧 ${name}さんは水汲みに行ったが、快晴で水は得られなかった` : `💧 ${name}さんは水汲みで ${ICON.water}+${water}`;
}

/**
 * 伐採の結果。showSickNote が false のとき（嵐の日など、翌日が来ない日）は「明日は行動できない」を出さない。
 */
export function woodText(name: string, extra: number, wood: number, bitten: boolean, showSickNote: boolean): string {
  if (extra === 0) return `🪓 ${name}さんは伐採で ${ICON.wood}+${wood}`;
  if (bitten) {
    return `🐍 ${name}さんは伐採で追加${extra}本に挑戦… ヘビに咬まれた！ ${ICON.wood}+${wood}${showSickNote ? "（明日は行動できない）" : ""}`;
  }
  return `🪓 ${name}さんは伐採で追加${extra}本に挑戦… 成功！ ${ICON.wood}+${wood}`;
}
