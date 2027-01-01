/** App Home の「あなたの記録」。 */

import type { MyStats } from "@/game/stats";
import { header, section } from "@/slack/blocks";
import type { HomeBlock } from "@/slack/port";
import { columns, HOME_SCREEN_LABEL, ratio, suppliesText } from "./parts";

export const myBlocks = (me: MyStats | null): HomeBlock[] => {
  const title = header(`🙋 ${HOME_SCREEN_LABEL.me}`);
  if (!me) return [title, section("あなたの記録はまだありません。参加したゲームが終わると、ここに載ります。")];
  return [
    title,
    columns(HOME_SCREEN_LABEL.me, [
      [
        { title: "参加・脱出", lines: [`参加: ${me.joined}回`, `脱出: ${ratio(me.escaped, me.joined, "回")}`] },
        { title: "集めた物資", lines: [suppliesText(me)] },
        { title: "災難", lines: [`ヘビに咬まれた: ${me.bitten}回`, `投票で脱落: ${me.votedOut}回`] },
      ],
    ]),
  ];
};
