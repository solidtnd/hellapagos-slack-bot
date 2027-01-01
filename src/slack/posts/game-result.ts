/** ゲームの結果の投稿。 */

import type { GameRecords } from "@/db/records";
import { currentStock } from "@/game/stock";
import type { GameOutcome } from "@/game/survival";
import { context, divider, header, section } from "@/slack/blocks";
import type { Block, Message } from "@/slack/port";
import { ICON, MORNING_TIME } from "@/slack/wording";
import { eliminatedList, eliminatedNames, names, postTitle, type Eliminated } from "./parts";

interface GameResultView {
  gameId: number;
  outcome: GameOutcome;
  /** 最後の日（かかった日数）。 */
  days: number;
  rafts: number;
  escaped: string[];
  eliminated: Eliminated[];
}

export const gameResultView = (records: GameRecords): GameResultView => {
  const { game, players } = records;
  return {
    gameId: game.id,
    outcome: game.outcome!,
    days: game.currentDay,
    rafts: currentStock(records).rafts,
    escaped: players.filter((p) => p.status === "escaped").map((p) => p.displayName),
    eliminated: eliminatedList(players),
  };
};

const OUTCOME_TEXT: Record<GameOutcome, string> = {
  escaped: `${ICON.raft} *脱出成功！* いかだで島を脱出した。`,
  all_dead: "💀 *全滅…* 参加者は誰も生き残れなかった。",
  hurricane_lost: "⛈ *嵐で全員敗北…* いかだに乗れる人がいなかった。",
  no_players: "🏝 *参加者なし* 誰も島に流れ着かなかった。",
};

/** ゲームの結果。homeUrl は、App Home を開くリンク。 */
export const gameResultMessage = (view: GameResultView, homeUrl: string): Message => {
  const title = postTitle(view.gameId, "終了");
  const blocks: Block[] = [header(title), section(OUTCOME_TEXT[view.outcome])];
  if (view.outcome !== "no_players") {
    blocks.push(
      section(`*脱出した人:* ${names(view.escaped)}\n*脱落者:* ${eliminatedNames(view.eliminated)}`),
      section(`かかった日数: ${view.days} ／ いかだの席: ${view.rafts}`),
    );
  }
  blocks.push(
    divider,
    section(`🏆 <${homeUrl}|これまでの記録を見る>`),
    context(`次のゲームは次の営業日の ${MORNING_TIME} から始まります。`),
  );
  return { text: title, blocks };
};
