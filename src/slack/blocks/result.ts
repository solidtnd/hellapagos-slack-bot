import type { GameOutcome } from "../../db/repository";
import type { VoteKind } from "../../game/survival";
import { ICON, MORNING_TIME } from "../messages";
import type { Block, Message } from "../port";
import { context, divider, eliminatedNames, gameTitle, header, names, section } from "./parts";

export type VoteResultView = {
  gameId: number;
  day: number;
  kind: VoteKind;
  /** 票の入った人と脱落者。得票の多い順に並べる。 */
  rows: { name: string; count: number; eliminated: boolean }[];
  tieBroken: boolean;
  noVotes: boolean;
};

/** 投票の結果。誰が誰に投票したかは出さない。 */
export function voteResultMessage(view: VoteResultView): Message {
  const shown = view.rows.filter((r) => r.count > 0 || r.eliminated).sort((a, b) => b.count - a.count);
  const lines = shown.map((r) => `${r.eliminated ? "❌" : "　"} ${r.name}さん ${r.count}票`);
  const leaving = view.kind === "hurricane" ? "島に残る" : "島を去る";
  const blocks: Block[] = [
    header(`🗳 ${view.day}日目の投票の結果`),
    section(lines.length > 0 ? lines.join("\n") : "（票はなかった）"),
    section(`${names(view.rows.filter((r) => r.eliminated).map((r) => r.name))}が${leaving}ことになった。`),
  ];
  if (view.noVotes) blocks.push(context("誰も投票しなかったので、bot が全員の中から抽選で選んだ。"));
  else if (view.tieBroken) blocks.push(context("同票だったので、bot が抽選で決めた。"));
  return { text: `${gameTitle(view.gameId)} ${view.day}日目の投票の結果`, blocks };
}

export type GameResultView = {
  gameId: number;
  outcome: GameOutcome;
  /** 最後の日（かかった日数）。 */
  days: number;
  rafts: number;
  escaped: string[];
  eliminated: { name: string; day: number }[];
};

const OUTCOME_TEXT: Record<GameOutcome, string> = {
  escaped: `${ICON.raft} *脱出成功！* いかだで島を脱出した。`,
  all_dead: "💀 *全滅…* 島の住人は誰も生き残れなかった。",
  hurricane_lost: "⛈ *嵐で全員敗北…* いかだに乗れる人がいなかった。",
  no_players: "🏝 *参加者なし* 誰も島に流れ着かなかった。",
};

/** ゲームの結果。 */
export function gameResultMessage(view: GameResultView): Message {
  const blocks: Block[] = [header(`${gameTitle(view.gameId)} 終了`), section(OUTCOME_TEXT[view.outcome])];
  if (view.outcome !== "no_players") {
    blocks.push(
      section(`*脱出した人:* ${names(view.escaped)}\n*脱落者:* ${eliminatedNames(view.eliminated)}`),
      section(`かかった日数: ${view.days}日 ／ いかだ: ${view.rafts}席`),
    );
  }
  blocks.push(divider, context(`次のゲームは翌営業日の ${MORNING_TIME} から始まります。`));
  return { text: `${gameTitle(view.gameId)} 終了`, blocks };
}
