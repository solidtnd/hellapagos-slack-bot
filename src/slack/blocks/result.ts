import type { GameOutcome } from "@/db/repository";
import { ICON, MORNING_TIME, san } from "@/slack/messages";
import type { Block, Message } from "@/slack/port";
import { context, divider, eliminatedNames, header, names, postTitle, section } from "./parts";

export interface VoteResultView {
  gameId: number;
  day: number;
  /** 票の入った人と脱落者。得票の多い順に並べる。 */
  rows: { name: string; count: number; eliminated: boolean }[];
  tieBroken: boolean;
  noVotes: boolean;
}

/** 投票の結果。誰が誰に投票したかは出さない。 */
export const voteResultMessage = (view: VoteResultView): Message => {
  const shown = view.rows.filter((r) => r.count > 0 || r.eliminated).sort((a, b) => b.count - a.count);
  const lines = shown.map((r) => `${r.eliminated ? "❌" : "　"} ${san(r.name)} ${r.count}票`);
  const title = postTitle(view.gameId, `${view.day}日目の投票の結果`);
  const blocks: Block[] = [
    header(title),
    section(lines.length > 0 ? lines.join("\n") : "（票はなかった）"),
    section(`${names(view.rows.filter((r) => r.eliminated).map((r) => r.name))}が犠牲になった。`),
  ];
  if (view.noVotes) blocks.push(context("誰も投票しなかったので、bot が全員の中から抽選で選んだ。"));
  else if (view.tieBroken) blocks.push(context("同票だったので、bot が抽選で決めた。"));
  return { text: title, blocks };
};

export interface GameResultView {
  gameId: number;
  outcome: GameOutcome;
  /** 最後の日（かかった日数）。 */
  days: number;
  rafts: number;
  escaped: string[];
  eliminated: { name: string; day: number }[];
}

const OUTCOME_TEXT: Record<GameOutcome, string> = {
  escaped: `${ICON.raft} *脱出成功！* いかだで島を脱出した。`,
  all_dead: "💀 *全滅…* 島の住人は誰も生き残れなかった。",
  hurricane_lost: "⛈ *嵐で全員敗北…* いかだに乗れる人がいなかった。",
  no_players: "🏝 *参加者なし* 誰も島に流れ着かなかった。",
};

/** ゲームの結果。homeUrl は、記録ページ（App Home）を開くリンク。 */
export const gameResultMessage = (view: GameResultView, homeUrl: string): Message => {
  const title = postTitle(view.gameId, "終了");
  const blocks: Block[] = [header(title), section(OUTCOME_TEXT[view.outcome])];
  if (view.outcome !== "no_players") {
    blocks.push(
      section(`*脱出した人:* ${names(view.escaped)}\n*脱落者:* ${eliminatedNames(view.eliminated)}`),
      section(`かかった日数: ${view.days} ／ いかだの席: ${view.rafts}`),
    );
  }
  blocks.push(divider, section(`🏆 <${homeUrl}|これまでの記録を見る>`), context(`次のゲームは翌営業日の ${MORNING_TIME} から始まります。`));
  return { text: title, blocks };
};
