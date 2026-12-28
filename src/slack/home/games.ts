/** App Home の「過去のゲーム」。 */

import type { GameStats } from "@/game/stats";
import { header } from "@/slack/blocks";
import type { HomeBlock } from "@/slack/port";
import type { DataTableBlock, DataTableCell, TableRawNumberCell } from "slack-edge";
import { emojiText, HOME_SCREEN_LABEL, text } from "./parts";

/** data_table に入る行数（見出しを除く）。 */
const TABLE_ROWS = 200;

const OUTCOME_CELL: Record<GameStats["outcome"], DataTableCell> = {
  escaped: emojiText("canoe", "脱出"),
  all_dead: emojiText("skull", "全滅"),
  hurricane_lost: emojiText("thunder_cloud_and_rain", "嵐で全員敗北"),
  no_players: text("参加者なし"),
};

/** 表の見出しを押したときに、文字ではなく数の順に並べ替えられるセル。 */
const number = (value: number, label: string): TableRawNumberCell => {
  return { type: "raw_number", value, text: label };
};

/** 「2026/12/01〜12/11」。文字の順に並べ替えても日付の順になるように、年から書いて桁をそろえる。 */
const period = (startedOn: string, endedOn: string): string => {
  const slash = (date: string) => date.replaceAll("-", "/");
  const sameYear = startedOn.slice(0, 4) === endedOn.slice(0, 4);
  return `${slash(startedOn)}〜${slash(sameYear ? endedOn.slice(5) : endedOn)}`;
};

const gamesTable = (games: readonly GameStats[]): DataTableBlock => {
  const newest = games[0]!.id;
  const oldest = games.at(-1)!.id;
  return {
    type: "data_table",
    caption: oldest === newest ? `第${newest}ゲーム` : `第${oldest}〜${newest}ゲーム`,
    page_size: 10,
    rows: [
      ["ゲーム", "期間", "結果", "日数", "脱出/参加", "いかだの席"].map(text),
      ...games.map((g) => [
        number(g.id, `第${g.id}ゲーム`),
        text(period(g.startedOn, g.endedOn)),
        OUTCOME_CELL[g.outcome],
        number(g.days, `${g.days}日`),
        text(`${g.escaped}/${g.players}人`),
        number(g.rafts, `${g.rafts}席`),
      ]),
    ],
  };
};

/** games は新しい順。 */
export const gamesBlocks = (games: readonly GameStats[]): HomeBlock[] => {
  const tables = Array.from({ length: Math.ceil(games.length / TABLE_ROWS) }, (_, i) =>
    gamesTable(games.slice(i * TABLE_ROWS, (i + 1) * TABLE_ROWS)),
  );
  return [header(`📜 ${HOME_SCREEN_LABEL.games}`), ...tables];
};
