/**
 * 夕方の処理（17:00）。「状態を進める」と「投稿する」の2段階に分ける。
 * 対象は、アクティブなゲームの current_day の日（今日の日付かどうかは問わない）。
 */

import { isBusinessDay, jstDate } from "@/calendar";
import type { Day, Game, NewAction } from "@/db/repository";
import type { Deps } from "@/deps";
import { chooseAutoAction, rollAction } from "@/game/actions";
import { LAST_JOIN_DAY } from "@/game/constants";
import { isSickOn, toDelta } from "@/game/records";
import { consume, deriveStock } from "@/game/state";
import { canEscape, evaluateEvening } from "@/game/survival";
import { postPending, postedBefore } from "./post";
import { runOnce, type JobReport } from "./run";

export const runEvening = async (deps: Deps): Promise<JobReport> => {
  const today = jstDate(deps.clock.now());
  if (!isBusinessDay(today)) return { date: today, holiday: true };
  await advanceEvening(deps, today);
  await postPending(deps);
  return { date: today, holiday: false };
};

const advanceEvening = async (deps: Deps, today: string): Promise<void> => {
  const { repo } = deps;
  const game = await repo.getActiveGame();
  if (!game) return;
  const day = await repo.getDay(game.id, game.currentDay);
  if (!day || (day.phase !== "action" && day.phase !== "closing")) return;
  // 予定時刻より前に朝の投稿が出ていなければ、誰もボタンを見ていないので判定しない
  if (!postedBefore(day.morningTs, deps.clock.now())) return;

  // a. 以降のアクションと参加者の登録を受け付けない
  if (day.phase === "action") await repo.changePhase(game.id, day.day, "action", "closing");
  await judge(deps, game, day, today);
};

/** b〜d. 読み取り → game/ で計算 → 1つの batch で書き込む。 */
const judge = async (deps: Deps, game: Game, day: Day, today: string): Promise<void> => {
  const { repo, rng } = deps;
  const records = await repo.loadRecords(game.id);
  if (!records) throw new Error(`ゲーム ${game.id} が読めない`);
  const now = deps.clock.now().toISOString();
  const weather = game.weather[day.day - 1]!;
  const statements = [repo.insertJobRun(game.id, day.day, "evening", now)];

  // 参加者が0人のとき（evaluateEvening より先に判定する）
  if (records.players.length === 0) {
    statements.push(repo.setPhase(game.id, day.day, "closed"));
    if (day.day >= LAST_JOIN_DAY) statements.push(repo.finishGame(game.id, "no_players", today));
    await runOnce(deps, statements);
    return;
  }
  const alive = records.players.filter((p) => p.status === "alive");
  if (alive.length === 0) {
    statements.push(repo.setPhase(game.id, day.day, "closed"), repo.finishGame(game.id, "all_dead", today));
    await runOnce(deps, statements);
    return;
  }

  const stockWith = (autos: readonly NewAction[]) =>
    deriveStock(
      records.players.length,
      [...records.actions, ...autos].map(toDelta),
      records.consumptions.map((c) => c.survivors),
    );

  // 代行: 生存していて、病気でなく（前の日に咬まれていない）、その日にアクションしていない参加者。
  // 1人ずつ、前の人の代行を含めた在庫を見て選ぶ。全員が同じ不足を見て、同じアクションに偏らないようにするため
  const acted = new Set(records.actions.filter((a) => a.day === day.day).map((a) => a.userId));
  const autos: NewAction[] = [];
  for (const p of alive.filter((p) => !acted.has(p.userId) && !isSickOn(p, day.day))) {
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
