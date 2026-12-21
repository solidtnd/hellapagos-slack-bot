/**
 * 朝の処理（9:00）。「状態を進める」と「投稿する」の2段階に分ける。
 */

import { isBusinessDay, jstDate } from "@/calendar";
import type { Day, Game } from "@/db/repository";
import type { Deps } from "@/deps";
import { GAME_DAYS } from "@/game/constants";
import { stockBeforeConsumption, validVotes } from "@/game/records";
import { consume } from "@/game/state";
import { canEscape } from "@/game/survival";
import { tallyVotes } from "@/game/vote";
import { createWeatherSequence } from "@/game/weather";
import { postPending, postedBefore } from "./post";
import { runOnce, type JobReport } from "./run";

export const runMorning = async (deps: Deps): Promise<JobReport> => {
  const today = jstDate(deps.clock.now());
  if (!isBusinessDay(today)) return { date: today, holiday: true };
  await advanceMorning(deps, today);
  await postPending(deps);
  return { date: today, holiday: false };
};

const advanceMorning = async (deps: Deps, today: string): Promise<void> => {
  const { repo } = deps;
  // a. 今日の分は済んでいる
  if ((await repo.getDayByDate(today)) || (await repo.hasGameEndedOn(today))) return;

  // b. アクティブなゲームがない → 新しいゲームを始める
  const game = await repo.getActiveGame();
  if (!game) {
    await runOnce(deps, repo.createGame(createWeatherSequence(deps.rng), today));
    return;
  }

  // c. current_day の phase で分ける
  const day = await repo.getDay(game.id, game.currentDay);
  if (!day) throw new Error(`ゲーム ${game.id} の ${game.currentDay}日目がない`);
  switch (day.phase) {
    case "vote":
      // 予定時刻より前に夕方の投稿が出ていなければ、誰も投票ボタンを見ていないので集計しない
      if (!postedBefore(day.eveningTs, deps.clock.now())) return;
      await repo.changePhase(game.id, day.day, "vote", "tallying");
      await tally(deps, game, day, today);
      return;
    case "tallying":
      await tally(deps, game, day, today);
      return;
    case "closed":
      await runOnce(deps, [
        repo.insertJobRun(game.id, day.day, "advance", deps.clock.now().toISOString()),
        ...advanceStatements(deps, game, day, today),
      ]);
      return;
    case "action":
    case "closing":
      // 前の日の夕方の処理が済んでいない。夕方の処理で取り戻す
      return;
  }
};

/** 投票の締め切りと集計。結果と次の日の準備を1つの batch で書く。 */
const tally = async (deps: Deps, game: Game, day: Day, today: string): Promise<void> => {
  const { repo } = deps;
  const records = await repo.loadRecords(game.id);
  if (!records) throw new Error(`ゲーム ${game.id} が読めない`);
  const votes = await repo.getVotes(game.id, day.day);

  const alive = records.players.filter((p) => p.status === "alive");
  const { eliminated } = tallyVotes(
    alive.map((p) => p.userId),
    validVotes(records.players, day.day, votes),
    day.eliminateCount ?? 0,
    deps.rng,
  );

  const remaining = alive.length - eliminated.length;
  const after = consume(stockBeforeConsumption(records, day.day), remaining);
  const ends = day.voteKind === "hurricane" || canEscape(after, remaining);

  const now = deps.clock.now().toISOString();
  const statements = [
    repo.insertJobRun(game.id, day.day, "tally", now),
    // 集計はこの日を終わらせるので、'closed' から次の日へ進める処理と同じ印も付ける。
    // 同時に走ったもう1つの朝の処理が、集計の後の 'closed' を読んで進めようとしても、ここで重複になる
    repo.insertJobRun(game.id, day.day, "advance", now),
    ...repo.eliminatePlayers(game.id, eliminated, day.day),
    repo.recordConsumption(game.id, day.day, remaining),
    repo.setPhase(game.id, day.day, "closed"),
  ];
  if (ends) {
    statements.push(repo.escapeAllAlive(game.id), repo.finishGame(game.id, "escaped", today));
  } else {
    statements.push(...advanceStatements(deps, game, day, today));
  }
  await runOnce(deps, statements);
};

/** 次の日へ進める文。嵐の日でゲームは必ず終わるので、12日目を過ぎて続くことはない。 */
const advanceStatements = (deps: Deps, game: Game, day: Day, today: string): D1PreparedStatement[] => {
  const next = day.day + 1;
  if (next > GAME_DAYS) throw new Error(`ゲーム ${game.id} が ${GAME_DAYS}日目を過ぎて続こうとした`);
  return deps.repo.advanceDay(game.id, next, today);
};
