/** アクションの結果として、朝の投稿のスレッドに書き込む文。 */

import { ACTION_ICON, ICON, san } from "@/slack/wording";

export const joinedText = (name: string, food: number, water: number): string => {
  return `🌊 ${san(name)}が島に流れ着いた！（${ICON.food}+${food} ${ICON.water}+${water}）`;
};

export const fishText = (name: string, food: number): string => {
  return `${ACTION_ICON.fish} ${san(name)}が釣りで ${ICON.food}+${food}`;
};

export const waterText = (name: string, water: number): string => {
  return water === 0
    ? `${ACTION_ICON.water} ${san(name)}が水汲みに行った… 快晴で水は得られなかった`
    : `${ACTION_ICON.water} ${san(name)}が水汲みで ${ICON.water}+${water}`;
};

/**
 * 伐採の結果。showSickNote が false のとき（嵐の日など、次の日が来ない日）は「次の営業日の夕方まで動けない」を出さない。
 */
export const woodText = (name: string, extra: number, wood: number, bitten: boolean, showSickNote: boolean): string => {
  if (extra === 0) return `${ACTION_ICON.wood} ${san(name)}が伐採で ${ICON.wood}+${wood}`;
  if (bitten) {
    return `🐍 ${san(name)}が伐採で追加${extra}本に挑戦… ヘビに咬まれた！ ${ICON.wood}+${wood}${showSickNote ? "（次の営業日の夕方まで動けない）" : ""}`;
  }
  return `${ACTION_ICON.wood} ${san(name)}が伐採で追加${extra}本に挑戦… 成功！ ${ICON.wood}+${wood}`;
};
