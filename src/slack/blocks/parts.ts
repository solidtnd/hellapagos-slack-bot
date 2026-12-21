import { WOOD_PER_SEAT } from "@/game/constants";
import type { Stock } from "@/game/state";
import { ICON, san } from "@/slack/messages";
import type { ButtonElement } from "@/slack/port";
import type { ContextBlock, DividerBlock, HeaderBlock, MrkdwnTextField, PlainTextField, SectionBlock } from "slack-edge";

export const mrkdwn = (text: string): MrkdwnTextField => {
  return { type: "mrkdwn", text };
};

export const plain = (text: string): PlainTextField => {
  return { type: "plain_text", text, emoji: true };
};

export const header = (text: string): HeaderBlock => {
  return { type: "header", text: plain(text) };
};

export const section = (text: string): SectionBlock => {
  return { type: "section", text: mrkdwn(text) };
};

/** 2列に並ぶ項目。スマホでは1列になる。 */
export const fields = (texts: string[]): SectionBlock => {
  return { type: "section", fields: texts.map(mrkdwn) };
};

export const context = (text: string): ContextBlock => {
  return { type: "context", elements: [mrkdwn(text)] };
};

export const divider: DividerBlock = { type: "divider" };

export const button = (actionId: string, text: string, value: string, style?: ButtonElement["style"]): ButtonElement => {
  return { type: "button", action_id: actionId, text: plain(text), value, ...(style ? { style } : {}) };
};

/** 「🐟 食料 34   💧 水 41   🛶 いかだの席 4（🪵 3/6）」 */
export const stockLine = (stock: Stock): string => {
  return `${ICON.food} 食料 ${stock.food}   ${ICON.water} 水 ${stock.water}   ${ICON.raft} いかだの席 ${stock.rafts}（${ICON.wood} ${stock.woodProgress}/${WOOD_PER_SEAT}）`;
};

/** 名前の一覧。空なら「なし」。 */
export const names = (list: readonly string[]): string => {
  return list.length === 0 ? "なし" : list.map(san).join(", ");
};

/** 脱落者の一覧。「Aさん（3日目）, Bさん（4日目）」。空なら「なし」。 */
export const eliminatedNames = (list: readonly { name: string; day: number }[]): string => {
  return list.length === 0 ? "なし" : list.map((p) => `${san(p.name)}（${p.day}日目）`).join(", ");
};

/** 投稿の見出し。通知の本文にも同じものを使う。「🏝 ヘルパゴス 第3ゲーム ─ 5日目の朝」 */
export const postTitle = (gameId: number, label: string): string => {
  return `🏝 ヘルパゴス 第${gameId}ゲーム ─ ${label}`;
};
