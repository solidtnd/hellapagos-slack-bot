/**
 * 夕方の処理（17:00）で状態を進める。受付を締め切り、代行をしてから、足りるか、脱出できるかを判定する。
 * 対象は、アクティブなゲームの今の日（今日の日付かどうかは問わない）。
 */

import type { Day, Game, NewAction } from "@/db/records";
import type { Deps } from "@/deps";
import { chooseAutoAction, rollAction } from "@/game/actions";
import { LAST_JOIN_DAY } from "@/game/constants";
import { whyCannotAct } from "@/game/players";
import { consume, currentStock } from "@/game/stock";
import { canEscape, evaluateEvening } from "@/game/survival";
import { weatherOn } from "@/game/weather";
import { postedBefore, runJob, runOnce, type JobReport } from "./run";

export const runEvening = (deps: Deps): Promise<JobReport> => runJob(deps, advanceEvening);

const advanceEvening = async (deps: Deps, today: string): Promise<void> => {
  const { repo } = deps;
  const game = await repo.getActiveGame();
  if (!game) return;
  const day = await repo.getCurrentDay(game);
  if (day.phase !== "action" && day.phase !== "closing") return;
  if (!postedBefore(day.morningTs, deps.clock.now())) return;

  // 以降のアクションと参加者の登録を受け付けない
  if (day.phase === "action") await repo.changePhase(game.id, day.day, "action", "closing");
  await judge(deps, game, day, today);
};

/** 記録を読み、代行と判定の結果を1つの batch で書き込む。 */
const judge = async (deps: Deps, game: Game, day: Day, today: string): Promise<void> => {
  const { repo, rng } = deps;
  const records = await repo.loadRecords(game.id);
  const now = deps.clock.now().toISOString();
  const weather = weatherOn(game.weather, day.day);
  const statements = [repo.insertJobRun(game.id, day.day, "evening", now)];

  // 参加者が0人のとき（evaluateEvening より先に判定する）
  if (records.players.length === 0) {
    statements.push(repo.setPhase(game.id, day.day, "closed"));
    if (day.day >= LAST_JOIN_DAY) statements.push(repo.finishGame(game.id, "no_players", today));
    await runOnce(deps, statements);
    return;
  }
  const alive = records.players.filter((p) => p.status === "alive");

  const stockWith = (autos: readonly NewAction[]) =>
    currentStock({ ...records, actions: [...records.actions, ...autos.map((a) => ({ ...a, day: day.day }))] });

  // 代行: その日にアクションできるのに、していない参加者。
  // 1人ずつ、前の人の代行を含めた在庫を見て選ぶ。全員が同じ不足を見て、同じアクションに偏らないようにするため
  const acted = new Set(records.actions.filter((a) => a.day === day.day).map((a) => a.userId));
  const autos: NewAction[] = [];
  for (const p of alive.filter((p) => whyCannotAct(p, day.day, acted.has(p.userId)) === null)) {
    const kind = chooseAutoAction(stockWith(autos), alive.length, weather, rng);
    autos.push({ userId: p.userId, kind, isAuto: true, ...rollAction(kind, 0, weather, rng), createdAt: now });
  }
  statements.push(...autos.map((a) => repo.insertAction(game.id, day.day, a)));

  // 在庫を求め（代行の分を含む）、判定する
  const stock = stockWith(autos);
  const outcome = evaluateEvening(stock, alive.length, weather.hurricane);
  switch (outcome.type) {
    case "consume":
      statements.push(repo.recordConsumption(game.id, day.day, outcome.survivors), repo.setPhase(game.id, day.day, "closed"));
      if (canEscape(consume(stock, outcome.survivors), outcome.survivors)) {
        statements.push(repo.escapeAllAlive(game.id), repo.finishGame(game.id, "escaped", today));
      }
      break;
    case "escape":
      statements.push(
        repo.recordConsumption(game.id, day.day, outcome.survivors),
        repo.setPhase(game.id, day.day, "closed"),
        repo.escapeAllAlive(game.id),
        repo.finishGame(game.id, "escaped", today),
      );
      break;
    case "vote":
      statements.push(repo.openVote(game.id, day.day, outcome.kind, outcome.eliminate));
      break;
    case "all_dead":
    case "hurricane_lost":
      // 生存者全員を、その日の脱落にする
      statements.push(
        repo.eliminateAllAlive(game.id, day.day),
        repo.setPhase(game.id, day.day, "closed"),
        repo.finishGame(game.id, outcome.type, today),
      );
      break;
  }
  await runOnce(deps, statements);
};
