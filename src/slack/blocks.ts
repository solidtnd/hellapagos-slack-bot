/** Block Kit の部品。投稿、モーダル、App Home のどれでも使う。 */

import type { ContextBlock, DividerBlock, HeaderBlock, MrkdwnTextField, PlainTextField, SectionBlock } from "slack-edge";
import type { ButtonElement } from "./port";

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

/** confirm を渡すと、押したときに確認のダイアログが出る。 */
export const button = (
  actionId: string,
  text: string,
  value: string,
  style?: ButtonElement["style"],
  confirm?: ButtonElement["confirm"],
): ButtonElement => {
  return { type: "button", action_id: actionId, text: plain(text), value, ...(style ? { style } : {}), ...(confirm ? { confirm } : {}) };
};
