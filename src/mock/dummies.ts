/**
 * ダミーの住人。本物の住人と同じ経路（slack/handlers/）で行動と投票をさせ、登録と持ち込み物資も確かめる。
 * 行動の種類と投票先は画面で選ぶ。結末を狙って作れるようにするため（モックは本番と同じ乱数を使う）。
 */

import type { Deps } from "@/deps";
import { ACTION_KINDS, LAST_JOIN_DAY, type ActionKind, type WoodExtra } from "@/game/constants";
import { isBittenOn, isSickOn } from "@/game/records";
import { handleActionButton, handleWoodSubmit } from "@/slack/handlers/action";
import { handleVoteSubmit } from "@/slack/handlers/vote";
import { ACTION_IDS, encodeDayRef } from "@/slack/ids";
import type { MockSlack } from "./slack";
import { mockTriggerId } from "./slack";
import { dummyId, isDummy } from "./users";

export interface DummyChoice {
  kind: ActionKind | "random";
  extra: WoodExtra;
}
/** 実行した人数と、対象外にした人数の理由ごとの内訳。画面にそのまま出す。 */
export interface DummyResult {
  done: number;
  skipped: { reason: string; count: number }[];
}
type MockDeps = Deps & { slack: MockSlack };

const NO_GAME: DummyResult = { done: 0, skipped: [{ reason: "進行中のゲームがない", count: 0 }] };

/** 対象外の理由（対象なら null）を、理由ごとの人数にまとめる。 */
const tally = (reasons: (string | null)[]): DummyResult["skipped"] => {
  const counts = new Map<string, number>();
  for (const r of reasons) if (r) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts].map(([reason, count]) => ({ reason, count }));
};

const actAs = async (deps: MockDeps, userId: string, gameId: number, day: number, choice: DummyChoice): Promise<void> => {
  const kind = choice.kind === "random" ? ACTION_KINDS[deps.rng.int(ACTION_KINDS.length)]! : choice.kind;
  const ref = encodeDayRef({ gameId, day });
  await handleActionButton(deps, { userId, actionId: ACTION_IDS[kind], value: ref, triggerId: mockTriggerId(userId) });
  if (kind === "wood") {
    await handleWoodSubmit(deps, { userId, privateMetadata: ref, extra: choice.kind === "random" ? 0 : choice.extra });
    await deps.slack.closeModal(userId);
  }
};

/** 新しいダミーを count 人、選んだ行動で参加させる。参加した日は、参加がその日の行動になる。 */
export const addDummies = async (deps: MockDeps, count: number, choice: DummyChoice): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const day = await deps.repo.getDay(game.id, game.currentDay);
  if (day?.phase !== "action") return { done: 0, skipped: [{ reason: "行動の受付中ではない", count }] };
  if (game.currentDay > LAST_JOIN_DAY) return { done: 0, skipped: [{ reason: `途中参加は${LAST_JOIN_DAY}日目まで`, count }] };

  const players = await deps.repo.getPlayers(game.id);
  const used = players.filter((p) => isDummy(p.userId)).length;
  for (let i = 1; i <= count; i++) await actAs(deps, dummyId(used + i), game.id, game.currentDay, choice);
  const joined = (await deps.repo.countPlayers(game.id)) - players.length;
  return { done: joined, skipped: tally(Array.from({ length: count - joined }, () => "参加できなかった")) };
};

/** 参加済みのダミー全員に、選んだ行動をさせる。行動できないダミーは理由ごとに数えて飛ばす。 */
export const actDummies = async (deps: MockDeps, choice: DummyChoice): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const records = (await deps.repo.loadRecords(game.id))!;
  const day = game.currentDay;
  const open = (await deps.repo.getDay(game.id, day))?.phase === "action";
  const acted = new Set(records.actions.filter((a) => a.day === day).map((a) => a.userId));
  const dummies = records.players.filter((p) => isDummy(p.userId));
  const reasonOf = (p: (typeof dummies)[number]): string | null => {
    if (p.status === "eliminated") return "脱落";
    if (p.status === "escaped") return "脱出済み";
    if (!open) return "行動の受付中ではない";
    if (isSickOn(p, day)) return "ヘビに咬まれて休み";
    if (acted.has(p.userId)) return "今日は行動済み";
    return null;
  };
  const reasons = dummies.map(reasonOf);
  const ready = dummies.filter((_, i) => reasons[i] === null);
  for (const p of ready) await actAs(deps, p.userId, game.id, day, choice);
  return { done: ready.length, skipped: tally(reasons) };
};

/** 投票できるダミー全員に投票させる。target が "random" なら、自分以外の生存者からランダムに選ぶ。 */
export const voteDummies = async (deps: MockDeps, target: string): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const day = game.currentDay;
  const open = (await deps.repo.getDay(game.id, day))?.phase === "vote";
  const players = await deps.repo.getPlayers(game.id);
  const dummies = players.filter((p) => isDummy(p.userId));
  const alive = players.filter((p) => p.status === "alive");
  const reasonOf = (p: (typeof dummies)[number]): string | null => {
    if (p.status === "eliminated") return "脱落";
    if (p.status === "escaped") return "脱出済み";
    if (!open) return "投票の受付中ではない";
    // その日に咬まれた人は投票できない（前の日に咬まれた人はできる）
    if (isBittenOn(p, day)) return "今日ヘビに咬まれた";
    if (alive.length < 2) return "投票先がいない";
    return null;
  };
  const reasons = dummies.map(reasonOf);
  const voters = dummies.filter((_, i) => reasons[i] === null);
  const ref = encodeDayRef({ gameId: game.id, day });
  for (const voter of voters) {
    const others = alive.filter((p) => p.userId !== voter.userId);
    const chosen = others.find((p) => p.userId === target) ?? others[deps.rng.int(others.length)]!;
    await handleVoteSubmit(deps, { userId: voter.userId, privateMetadata: ref, targetId: chosen.userId });
  }
  return { done: voters.length, skipped: tally(reasons) };
};
