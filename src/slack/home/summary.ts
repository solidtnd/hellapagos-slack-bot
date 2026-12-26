/** App Home の「みんなの記録」。 */

import { summarizeGames, type GameStats } from "@/game/stats";
import { header } from "@/slack/blocks";
import type { HomeBlock } from "@/slack/port";
import { columns, HOME_SCREEN_LABEL, NOT_YET, ratio, suppliesText } from "./parts";

export const summaryBlocks = (games: readonly GameStats[]): HomeBlock[] => {
  const s = summarizeGames(games);
  return [
    header(`🏝 ${HOME_SCREEN_LABEL.summary}`),
    columns(HOME_SCREEN_LABEL.summary, [
      [
        {
          title: "成績",
          lines: [
            `ゲーム数: ${s.games}回`,
            `脱出成功率: ${ratio(s.escapedGames, s.played, "回")}`,
            `延べ脱出: ${ratio(s.escaped, s.joined, "人")}`,
          ],
        },
        {
          title: "結末",
          lines: [
            `最短の脱出: ${s.fastestEscape === null ? NOT_YET : `${s.fastestEscape}日`}`,
            `全滅: ${s.allDead}回`,
            `嵐で全員敗北: ${s.hurricaneLost}回`,
          ],
        },
        { title: "1ゲームの最多", lines: [`いかだの席: ${s.mostRafts}席`, `参加: ${s.mostPlayers}人`] },
      ],
      [{ title: "集めた物資", lines: [suppliesText(s)] }],
    ]),
  ];
};
