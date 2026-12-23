/**
 * 定時処理の「投稿する段階」。ts が NULL のものだけを投稿し、投稿できたら ts を保存する。
 * 投稿に失敗しても状態はずれない。次に実行したときに、まだ投稿していないものから投稿し直す。
 */

import type { Day, Game, GameRecords, VoteRecord } from "@/db/repository";
import type { Deps } from "@/deps";
import { eveningMessage } from "@/slack/blocks/evening";
import { morningMessage } from "@/slack/blocks/morning";
import { gameResultMessage, voteResultMessage } from "@/slack/blocks/result";
import { eveningView, gameResultView, morningView, voteResultView } from "@/slack/views";

/**
 * 投稿が、定時処理の予定時刻より前に出ていたか。Slack の ts は投稿した時刻（UNIX 秒.連番）。
 */
export const postedBefore = (ts: string | null, at: Date): boolean => {
  return ts !== null && Number(ts.split(".")[0]) * 1000 < at.getTime();
};

/** 判定が済み、夕方の投稿を出せる phase。 */
const JUDGED: ReadonlySet<Day["phase"]> = new Set(["vote", "tallying", "closed"]);

/**
 * 投稿の段階の対象。まず、結果をまだ投稿していない最新の終了済みゲーム、続けてアクティブなゲーム。
 * 夕方にゲームが終わって止まった場合でも、翌朝に新しいゲームの朝の投稿より先に、前のゲームの結果が出る。
 */
export const postPending = async (deps: Deps): Promise<void> => {
  const finished = await deps.repo.getLatestUnpostedFinishedGame();
  if (finished) await postGame(deps, finished);
  const active = await deps.repo.getActiveGame();
  if (active) await postGame(deps, active);
};

/**
 * 1つのゲームについて、まだ投稿していないものを順に投稿する。
 * 日ごとに 夕方の投稿 → 投票の結果、最後に ゲームの結果 → 朝の投稿。
 */
const postGame = async (deps: Deps, game: Game): Promise<void> => {
  const { repo, slack, channelId, homeUrl } = deps;
  const days = await repo.getDays(game.id);
  let records: GameRecords | null = null;
  const load = async () => (records ??= (await repo.loadRecords(game.id))!);

  for (const day of days) {
    let votes: VoteRecord[] | null = null;
    const loadVotes = async () => (votes ??= await repo.getVotes(game.id, day.day));
    if (JUDGED.has(day.phase) && day.eveningTs === null) {
      const r = await load();
      // 朝の投稿のボタンを外し、受付終了と表示する（何度実行しても結果は同じ）
      if (day.morningTs) {
        await slack.update({ channel: channelId, ts: day.morningTs, ...morningMessage(morningView(r, day.day, false)) });
      }
      const votes = day.voteKind ? await loadVotes() : [];
      const { ts } = await slack.postMessage({ channel: channelId, ...eveningMessage(eveningView(r, day, votes)) });
      await repo.setEveningTs(game.id, day.day, ts);
      day.eveningTs = ts;
    }
    if (day.voteKind && day.phase === "closed" && day.voteResultTs === null) {
      const r = await load();
      const votes = await loadVotes();
      // 投票の締め切り: 夕方の投稿から投票ボタンを外す
      if (day.eveningTs) {
        await slack.update({ channel: channelId, ts: day.eveningTs, ...eveningMessage(eveningView(r, day, votes)) });
      }
      const { ts } = await slack.postMessage({ channel: channelId, ...voteResultMessage(voteResultView(r, day, votes)) });
      await repo.setVoteResultTs(game.id, day.day, ts);
    }
  }

  if (game.status === "finished" && game.resultTs === null) {
    const { ts } = await slack.postMessage({ channel: channelId, ...gameResultMessage(gameResultView(await load()), homeUrl) });
    await repo.setResultTs(game.id, ts);
  }

  const current = days.find((d) => d.day === game.currentDay);
  if (game.status === "active" && current?.phase === "action" && current.morningTs === null) {
    const { ts } = await slack.postMessage({ channel: channelId, ...morningMessage(morningView(await load(), current.day, true)) });
    await repo.setMorningTs(game.id, current.day, ts);
  }
};
