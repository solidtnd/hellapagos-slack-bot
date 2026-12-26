import type { Block, Message } from "@/slack/port";
import type { Button } from "slack-edge";

/** 投稿のテキスト部分をつなげる（表示の確認用）。 */
export const textOf = (message: Message): string => {
  return (message.blocks ?? [])
    .map((b: Block) => {
      if (b.type === "section" && b.fields) return b.fields.map((f) => f.text).join(" | ");
      if (b.type === "section" || b.type === "header") return b.text!.text;
      if (b.type === "context") return b.elements.map((e) => ("text" in e ? e.text : "")).join(" ");
      if (b.type === "actions")
        return buttonsIn(b.elements)
          .map((e) => `[${e.text.text}]`)
          .join(" ");
      return "---";
    })
    .join("\n");
};

/** actions ブロックの要素のうち、ボタンだけ。 */
const buttonsIn = (elements: { type: string }[]): Button[] => {
  return elements.filter((e): e is Button => e.type === "button");
};

export const buttonsOf = (message: Message): Button[] => {
  return (message.blocks ?? []).flatMap((b) => (b.type === "actions" ? buttonsIn(b.elements) : []));
};
