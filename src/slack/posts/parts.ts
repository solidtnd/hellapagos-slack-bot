/**
 * チャンネルへの投稿で使う、見出しと在庫と名前の一覧。
 * 投稿は、○○View() が DB の記録から値を求め、○○Message() がその値を Block Kit にする。
 * いつ作り直しても同じ内容になるように、DB から読める情報だけを使う。
 */

import type { Player } from "@/db/records";
import { WOOD_PER_SEAT } from "@/game/constants";
import type { Stock } from "@/game/stock";
import { ICON, san } from "@/slack/wording";

/** 脱落者と、脱落した日。 */
export interface Eliminated {
  name: string;
  day: number;
}

/** before 日目より前に脱落した人の一覧。脱落した日の順。before を省くと全員。 */
export const eliminatedList = (players: readonly Player[], before = Infinity): Eliminated[] => {
  return players
    .filter((p) => p.status === "eliminated" && p.eliminatedDay! < before)
    .map((p) => ({ name: p.displayName, day: p.eliminatedDay! }))
    .sort((a, b) => a.day - b.day);
};

/** 「🐟×34   💧×41   🛶 いかだの席 4（🪵 3/6）」 */
export const stockLine = (stock: Stock): string => {
  return `${ICON.food}×${stock.food}   ${ICON.water}×${stock.water}   ${ICON.raft} いかだの席 ${stock.rafts}（${ICON.wood} ${stock.woodProgress}/${WOOD_PER_SEAT}）`;
};

/** 名前の一覧。空なら「なし」。 */
export const names = (list: readonly string[]): string => {
  return list.length === 0 ? "なし" : list.map(san).join(", ");
};

/** 脱落者の一覧。「Aさん（3日目）, Bさん（4日目）」。空なら「なし」。 */
export const eliminatedNames = (list: readonly Eliminated[]): string => {
  return list.length === 0 ? "なし" : list.map((p) => `${san(p.name)}（${p.day}日目）`).join(", ");
};

/** 投稿の見出し。通知の本文にも同じものを使う。「🏝 ヘルパゴス 第3ゲーム ─ 5日目の朝」 */
export const postTitle = (gameId: number, label: string): string => {
  return `🏝 ヘルパゴス 第${gameId}ゲーム ─ ${label}`;
};
