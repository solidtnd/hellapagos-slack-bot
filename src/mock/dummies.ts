/**
 * ダミーの参加者。本物の参加者と同じ経路（slack/handlers/）でアクションと投票をさせ、登録と持ち込み物資も確かめる。
 * アクションの種類と投票先は画面で選ぶ。結末を狙って作れるようにするため（モックは本番と同じ乱数を使う）。
 */

import { ACTION_KINDS, LAST_JOIN_DAY, type ActionKind, type WoodExtra } from "@/game/constants";
import { whyCannotAct, whyCannotVote } from "@/game/players";
import { handleActionButton, handleWoodSubmit } from "@/slack/handlers/action";
import { handleVoteSubmit } from "@/slack/handlers/vote";
import { ACTION_IDS, encodeDayRef } from "@/slack/ids";
import type { MockDeps } from "./deps";
import { mockTriggerId } from "./slack";
import { dummyId, isDummy } from "./users";

export interface DummyChoice {
  kind: ActionKind | "random";
  extra: WoodExtra;
}
/** 実行した人数と、対象外にした人数の理由ごとの内訳。画面にそのまま出す。 */
interface DummyResult {
  done: number;
  skipped: { reason: string; count: number }[];
}

const NO_GAME: DummyResult = { done: 0, skipped: [{ reason: "進行中のゲームがない", count: 0 }] };

/** 受付中かどうかによらず、対象外になる理由。 */
const LEFT_REASON = { eliminated: "脱落", escaped: "脱出済み" };
const CANNOT_ACT_REASON = { ...LEFT_REASON, sick: "ヘビに咬まれて休み", acted: "今日はアクション済み" };
const CANNOT_VOTE_REASON = { ...LEFT_REASON, bitten: "今日ヘビに咬まれた" };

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

/** 新しいダミーを count 人、選んだアクションで参加させる。参加した日は、参加がその日のアクションになる。 */
export const addDummies = async (deps: MockDeps, count: number, choice: DummyChoice): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const day = await deps.repo.getCurrentDay(game);
  if (day.phase !== "action") return { done: 0, skipped: [{ reason: "アクションの受付中ではない", count }] };
  if (game.currentDay > LAST_JOIN_DAY) return { done: 0, skipped: [{ reason: `途中参加は${LAST_JOIN_DAY}日目まで`, count }] };

  const players = await deps.repo.getPlayers(game.id);
  const used = players.filter((p) => isDummy(p.userId)).length;
  for (let i = 1; i <= count; i++) await actAs(deps, dummyId(used + i), game.id, game.currentDay, choice);
  const joined = (await deps.repo.getPlayers(game.id)).length - players.length;
  return { done: joined, skipped: tally(Array.from({ length: count - joined }, () => "参加できなかった")) };
};

/** 参加済みのダミー全員に、選んだアクションをさせる。アクションできないダミーは理由ごとに数えて飛ばす。 */
export const actDummies = async (deps: MockDeps, choice: DummyChoice): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const records = await deps.repo.loadRecords(game.id);
  const day = game.currentDay;
  const open = (await deps.repo.getCurrentDay(game)).phase === "action";
  const acted = new Set(records.actions.filter((a) => a.day === day).map((a) => a.userId));
  const dummies = records.players.filter((p) => isDummy(p.userId));
  const reasonOf = (p: (typeof dummies)[number]): string | null => {
    if (p.status !== "alive") return LEFT_REASON[p.status];
    if (!open) return "アクションの受付中ではない";
    const reason = whyCannotAct(p, day, acted.has(p.userId));
    return reason && CANNOT_ACT_REASON[reason];
  };
  const reasons = dummies.map(reasonOf);
  const ready = dummies.filter((_, i) => reasons[i] === null);
  for (const p of ready) await actAs(deps, p.userId, game.id, day, choice);
  return { done: ready.length, skipped: tally(reasons) };
};

/** 投票できるダミー全員に投票させる。target が "random" なら、自分も含めた生存者からランダムに選ぶ。 */
export const voteDummies = async (deps: MockDeps, target: string): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const day = game.currentDay;
  const open = (await deps.repo.getCurrentDay(game)).phase === "vote";
  const players = await deps.repo.getPlayers(game.id);
  const dummies = players.filter((p) => isDummy(p.userId));
  const alive = players.filter((p) => p.status === "alive");
  const reasonOf = (p: (typeof dummies)[number]): string | null => {
    if (p.status !== "alive") return LEFT_REASON[p.status];
    if (!open) return "投票の受付中ではない";
    const reason = whyCannotVote(p, day);
    return reason && CANNOT_VOTE_REASON[reason];
  };
  const reasons = dummies.map(reasonOf);
  const voters = dummies.filter((_, i) => reasons[i] === null);
  const ref = encodeDayRef({ gameId: game.id, day });
  for (const voter of voters) {
    const chosen = alive.find((p) => p.userId === target) ?? alive[deps.rng.int(alive.length)]!;
    await handleVoteSubmit(deps, { userId: voter.userId, privateMetadata: ref, targetId: chosen.userId });
  }
  return { done: voters.length, skipped: tally(reasons) };
};
