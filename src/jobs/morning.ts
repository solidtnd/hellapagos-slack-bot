/** 朝の処理（9:00）で状態を進める。前の日の投票を締め切って集計し、次の日か新しいゲームを始める。 */

import type { Day, Game } from "@/db/records";
import type { Deps } from "@/deps";
import { countVotes, pickEliminated, validVotes } from "@/game/vote";
import { createWeatherSequence } from "@/game/weather";
import { postedBefore, runJob, runOnce, type JobReport } from "./run";

export const runMorning = (deps: Deps): Promise<JobReport> => runJob(deps, advanceMorning);

const advanceMorning = async (deps: Deps, today: string): Promise<void> => {
  const { repo } = deps;
  // 今日の分は済んでいる
  if ((await repo.getDayByDate(today)) || (await repo.hasGameEndedOn(today))) return;

  const game = await repo.getActiveGame();
  if (!game) {
    await runOnce(deps, repo.createGame(createWeatherSequence(deps.rng), today));
    return;
  }

  const day = await repo.getCurrentDay(game);
  switch (day.phase) {
    case "vote":
      if (!postedBefore(day.eveningTs, deps.clock.now())) return;
      await repo.changePhase(game.id, day.day, "vote", "tallying");
      await tally(deps, game, day, today);
      return;
    case "tallying":
      // 前に実行したときに、締め切った後で止まった
      await tally(deps, game, day, today);
      return;
    case "closed":
      await runOnce(deps, [
        repo.insertJobRun(game.id, day.day, "advance", deps.clock.now().toISOString()),
        ...repo.advanceDay(game.id, day.day + 1, today),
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
  const votes = await repo.getVotes(game.id, day.day);

  const alive = records.players.filter((p) => p.status === "alive");
  const { counts } = countVotes(
    alive.map((p) => p.userId),
    validVotes(records.players, day.day, votes),
  );
  const eliminated = pickEliminated(counts, day.eliminateCount!, deps.rng);
  const remaining = alive.length - eliminated.length;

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
  // 不足の投票の後は、残った人数で水か食料をちょうど使い切るので、脱出の条件は満たさない
  if (day.voteKind === "hurricane") {
    statements.push(repo.escapeAllAlive(game.id), repo.finishGame(game.id, "escaped", today));
  } else {
    statements.push(...repo.advanceDay(game.id, day.day + 1, today));
  }
  await runOnce(deps, statements);
};
