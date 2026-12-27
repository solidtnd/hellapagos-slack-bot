/**
 * ダミーの参加者。本物の参加者と同じ経路（slack/handlers/）でアクションと投票をさせ、登録と持ち込み物資も確かめる。
 * アクションの種類と投票先は画面で選ぶ。結末を狙って作れるようにするため（モックは本番と同じ乱数を使う）。
 */

import type { Player } from "@/db/records";
import { ACTION_KINDS, LAST_JOIN_DAY, type ActionKind, type WoodExtra } from "@/game/constants";
import { whyCannotAct, whyCannotVote } from "@/game/players";
import { handleActionButton, handleWoodSubmit } from "@/slack/handlers/action";
import { handleVoteSubmit } from "@/slack/handlers/vote";
import { encodeDayRef } from "@/slack/ids";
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

const REASON_TEXT = {
  eliminated: "脱落",
  sick: "ヘビに咬まれて休み",
  acted: "今日はアクション済み",
  bitten: "今日ヘビに咬まれた",
};

interface DummyTask {
  /** 受付中か。 */
  open: boolean;
  /** 受付中でないときに、対象外の理由として出す文。 */
  closedText: string;
  whyNot: (p: Player) => keyof typeof REASON_TEXT | null;
  run: (p: Player) => Promise<void>;
}

/** 参加済みのダミーのうち、できる人全員に run をさせる。できないダミーは理由ごとに数えて飛ばす。 */
const runDummies = async (players: readonly Player[], { open, closedText, whyNot, run }: DummyTask): Promise<DummyResult> => {
  let done = 0;
  const skipped = new Map<string, number>();
  for (const p of players.filter((p) => isDummy(p.userId))) {
    const reason = whyNot(p);
    // 脱落した人は、受付中かどうかによらず「脱落」に数える
    const text = !open && reason !== "eliminated" ? closedText : reason && REASON_TEXT[reason];
    if (text) {
      skipped.set(text, (skipped.get(text) ?? 0) + 1);
    } else {
      await run(p);
      done++;
    }
  }
  return { done, skipped: [...skipped].map(([reason, count]) => ({ reason, count })) };
};

const actAs = async (deps: MockDeps, userId: string, gameId: number, day: number, choice: DummyChoice): Promise<void> => {
  const kind = choice.kind === "random" ? ACTION_KINDS[deps.rng.int(ACTION_KINDS.length)]! : choice.kind;
  const ref = encodeDayRef({ gameId, day });
  await handleActionButton(deps, { userId, kind, value: ref, triggerId: mockTriggerId(userId) });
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

  const used = (await deps.repo.getPlayers(game.id)).filter((p) => isDummy(p.userId)).length;
  for (let i = 1; i <= count; i++) await actAs(deps, dummyId(used + i), game.id, game.currentDay, choice);
  return { done: count, skipped: [] };
};

/** 参加済みのダミー全員に、選んだアクションをさせる。 */
export const actDummies = async (deps: MockDeps, choice: DummyChoice): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const records = await deps.repo.loadRecords(game.id);
  const day = game.currentDay;
  const acted = new Set(records.actions.filter((a) => a.day === day).map((a) => a.userId));
  return runDummies(records.players, {
    open: (await deps.repo.getCurrentDay(game)).phase === "action",
    closedText: "アクションの受付中ではない",
    whyNot: (p) => whyCannotAct(p, day, acted.has(p.userId)),
    run: (p) => actAs(deps, p.userId, game.id, day, choice),
  });
};

/** 投票できるダミー全員に投票させる。target が "random" なら、自分も含めた生存者からランダムに選ぶ。 */
export const voteDummies = async (deps: MockDeps, target: string): Promise<DummyResult> => {
  const game = await deps.repo.getActiveGame();
  if (!game) return NO_GAME;
  const day = game.currentDay;
  const players = await deps.repo.getPlayers(game.id);
  const alive = players.filter((p) => p.status === "alive");
  return runDummies(players, {
    open: (await deps.repo.getCurrentDay(game)).phase === "vote",
    closedText: "投票の受付中ではない",
    whyNot: (p) => whyCannotVote(p, day),
    run: async (p) => {
      const chosen = alive.find((a) => a.userId === target) ?? alive[deps.rng.int(alive.length)]!;
      await handleVoteSubmit(deps, { userId: p.userId, privateMetadata: encodeDayRef({ gameId: game.id, day }), targetId: chosen.userId });
    },
  });
};
