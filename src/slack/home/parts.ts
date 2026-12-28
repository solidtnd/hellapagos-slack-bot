/** App Home の複数の画面で使う言葉と部品。 */

import { section } from "@/slack/blocks";
import type { HomeScreen } from "@/slack/ids";
import { ICON } from "@/slack/wording";
import type { LayoutBlock, RichTextBlock, TableRawTextCell } from "slack-edge";

/** 画面の名前。切り替えボタンと、画面の見出しに使う。 */
export const HOME_SCREEN_LABEL: Record<HomeScreen, string> = {
  summary: "みんなの記録",
  ranking: "ランキング・称号",
  me: "あなたの記録",
  trends: "傾向",
  games: "過去のゲーム",
};

/** 割合の分母がまだ0のときや、まだ起きていないことに出す。 */
export const NOT_YET = "まだない";

/** 「7/11回（64%）」。 */
export const ratio = (part: number, whole: number, unit: string): string => {
  return whole === 0 ? NOT_YET : `${part}/${whole}${unit}（${percent(part, whole)}%）`;
};

export const percent = (part: number, whole: number): number => {
  return Math.round((part / whole) * 100);
};

export const field = (label: string, value: string): string => {
  return `*${label}*\n${value}`;
};

export const suppliesText = (s: { food: number; water: number; wood: number }): string => {
  return `${ICON.food}×${s.food}   ${ICON.water}×${s.water}   ${ICON.wood}×${s.wood}`;
};

/** 表のセル。mrkdwn として読まれないので、名前もそのまま入れられる。 */
export const text = (value: string): TableRawTextCell => {
  return { type: "raw_text", text: value };
};

/**
 * 先頭に絵文字を付けた表のセル。emoji は Slack での絵文字の名前。
 * raw_text に入れた絵文字は Slack の絵文字に変換されず、ほかの場所と絵柄が変わるので、絵文字の要素として入れる。
 */
export const emojiText = (emoji: string, value: string): RichTextBlock => {
  return {
    type: "rich_text",
    elements: [
      {
        type: "rich_text_section",
        elements: [
          { type: "emoji", name: emoji },
          { type: "text", text: ` ${value}` },
        ],
      },
    ],
  };
};

/** 見出しと、その下に並べる行のまとまり。 */
interface Group {
  title: string;
  lines: string[];
}

/**
 * まとまりを、1行に3つまで横に並べる。スマホでは縦に並ぶ。
 * PC では全体の幅に上限があり、3つ並べると1つに全角で14文字ほどしか入らないので、行は短く書く。
 * layout を表示できない古いアプリには、同じ文を縦に並べて出す。
 */
export const columns = (label: string, rows: readonly (readonly Group[])[]): LayoutBlock => {
  const sections = rows.map((groups) => groups.map((g) => section(field(g.title, g.lines.join("\n")))));
  return { type: "layout", label, rows: sections.map((s) => ({ items: s.map((block) => ({ block })) })), fallback: sections.flat() };
};
