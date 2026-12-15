/**
 * ダミーの住人。本物の住人と同じ経路（slack/handlers/）で行動と投票をさせ、登録と持ち込み物資も確かめる。
 * 行動の種類と投票先は画面で選ぶ。結末を狙って作れるようにするため（モックは本番と同じ乱数を使う）。
 */

import type { Deps } from "../deps";
import { ACTION_KINDS, type ActionKind, type WoodExtra } from "../game/constants";
import { handleActionButton, handleWoodSubmit } from "../slack/handlers/action";
import { handleVoteSubmit } from "../slack/handlers/vote";
import { ACTION_IDS, encodeDayRef } from "../slack/ids";
import { eligibleVoters, isSickOn } from "../game/records";
import type { MockSlack } from "./slack";
import { mockTriggerId } from "./slack";
import { dummyId, isDummy } from "./users";

export type DummyChoice = { kind: ActionKind | "random"; extra: WoodExtra };
export type DummyResult = { done: number; skipped: number };
type MockDeps = Deps & { slack: MockSlack };

async function actAs(deps: MockDeps, userId: string, gameId: number, day: number, choice: DummyChoice): Promise<void> {
  const kind = choice.kind === "random" ? ACTION_KINDS[deps.rng.int(ACTION_KINDS.length)]! : choice.kind;
  const ref = encodeDayRef({ gameId, day });
  await handleActionButton(deps, { userId, actionId: ACTION_IDS[kind], value: ref, triggerId: mockTriggerId(userId) });
  if (kind === "wood") {
    await handleWoodSubmit(deps, { userId, privateMetadata: ref, extra: choice.kind === "random" ? 0 : choice.extra });
    await deps.slack.closeModal(userId);
  }
}

/** 新しいダミーを count 人、選んだ行動で参加させる。 */
export async function addDummies(deps: MockDeps, count: number, choice: DummyChoice): Promise<DummyResult> {
  const game = await deps.repo.getActiveGame();
  if (!game) return { done: 0, skipped: count };
  const players = await deps.repo.getPlayers(game.id);
  const used = players.filter((p) => isDummy(p.userId)).length;
  const before = players.length;
  for (let i = 1; i <= count; i++) await actAs(deps, dummyId(used + i), game.id, game.currentDay, choice);
  const joined = (await deps.repo.countPlayers(game.id)) - before;
  return { done: joined, skipped: count - joined };
}

/** 参加済みのダミー全員に、選んだ行動をさせる。行動できないダミーは飛ばす。 */
export async function actDummies(deps: MockDeps, choice: DummyChoice): Promise<DummyResult> {
  const game = await deps.repo.getActiveGame();
  if (!game) return { done: 0, skipped: 0 };
  const records = await deps.repo.loadRecords(game.id);
  const day = game.currentDay;
  const dummies = records!.players.filter((p) => isDummy(p.userId));
  const acted = new Set(records!.actions.filter((a) => a.day === day).map((a) => a.userId));
  const ready = dummies.filter((p) => p.status === "alive" && !isSickOn(p, day) && !acted.has(p.userId));
  for (const p of ready) await actAs(deps, p.userId, game.id, day, choice);
  return { done: ready.length, skipped: dummies.length - ready.length };
}

/** 投票できるダミー全員に投票させる。target が "random" なら、自分以外の生存者からランダムに選ぶ。 */
export async function voteDummies(deps: MockDeps, target: string): Promise<DummyResult> {
  const game = await deps.repo.getActiveGame();
  if (!game) return { done: 0, skipped: 0 };
  const day = game.currentDay;
  const players = await deps.repo.getPlayers(game.id);
  const dummies = players.filter((p) => isDummy(p.userId));
  const voters = eligibleVoters(players, day).filter((p) => p.status === "alive" && isDummy(p.userId));
  const alive = players.filter((p) => p.status === "alive");
  const ref = encodeDayRef({ gameId: game.id, day });
  for (const voter of voters) {
    const others = alive.filter((p) => p.userId !== voter.userId);
    if (others.length === 0) continue;
    const fixed = others.find((p) => p.userId === target);
    const chosen = fixed ?? others[deps.rng.int(others.length)]!;
    await handleVoteSubmit(deps, { userId: voter.userId, privateMetadata: ref, targetId: chosen.userId });
  }
  return { done: voters.length, skipped: dummies.length - voters.length };
}
