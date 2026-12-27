import type { ModalView } from "@/slack/port";

/** 投票のモーダルから、投票先を選ぶセレクトメニューを取り出す。 */
export const voteSelectOf = (view: ModalView) => {
  const input = view.blocks.find((b) => b.type === "input");
  if (input?.type !== "input" || input.element.type !== "static_select") throw new Error("セレクトメニューがない");
  return input.element;
};
