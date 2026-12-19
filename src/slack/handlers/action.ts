/**
 * アクションボタンと伐採のモーダル。Slack のライブラリには依存せず、素のデータを受け取る。
 */

import type { Day, Game, NewAction, Player } from "../../db/repository";
import type { Deps } from "../../deps";
import { rollAction } from "../../game/actions";
import { LAST_JOIN_DAY, MAX_WOOD_EXTRA, type ActionKind, type WoodExtra } from "../../game/constants";
import { startingSupply } from "../../game/state";
import { woodModal } from "../blocks/modals";
import { morningMessage } from "../blocks/morning";
import { fishText, joinedText, waterText, woodText } from "../blocks/thread";
import { ACTION_IDS } from "../ids";
import { isSickOn } from "../../game/records";
import { EPHEMERAL } from "../messages";
import { morningView } from "../views";
import { currentDayOf, tell } from "./common";

export type ActionButtonInput = { userId: string; actionId: string; value: string; triggerId: string };
export type WoodSubmitInput = { userId: string; privateMetadata: string; extra: number };

const KIND_BY_ACTION_ID: Record<string, ActionKind> = {
  [ACTION_IDS.fish]: "fish",
  [ACTION_IDS.water]: "water",
  [ACTION_IDS.wood]: "wood",
};

/**
 * 行動できるかを確かめる。だめなら本人に理由を伝えて null を返す。
 * 返す player は、未登録なら null。
 */
async function checkCanAct(deps: Deps, userId: string, encodedRef: string): Promise<{ game: Game; day: Day; player: Player | null } | null> {
  const current = await currentDayOf(deps, userId, encodedRef);
  if (!current) return null;
  const { game, day } = current;
  if (day.phase !== "action") {
    await tell(deps, userId, EPHEMERAL.closed);
    return null;
  }
  const player = await deps.repo.getPlayer(game.id, userId);
  if (!player) {
    if (day.day > LAST_JOIN_DAY) {
      await tell(deps, userId, EPHEMERAL.lateJoin);
      return null;
    }
  } else if (player.status === "eliminated") {
    await tell(deps, userId, EPHEMERAL.eliminated);
    return null;
  } else if (player.status === "escaped") {
    await tell(deps, userId, EPHEMERAL.escaped);
    return null;
  } else if (isSickOn(player, day.day)) {
    await tell(deps, userId, EPHEMERAL.sick);
    return null;
  } else if (await deps.repo.hasActed(game.id, day.day, userId)) {
    await tell(deps, userId, EPHEMERAL.alreadyActed);
    return null;
  }
  return { game, day, player };
}

/** アクションボタン。釣りと水汲みはその場で判定し、伐採はモーダルを開く。 */
export async function handleActionButton(deps: Deps, input: ActionButtonInput): Promise<void> {
  const kind = KIND_BY_ACTION_ID[input.actionId];
  if (!kind) throw new Error(`知らないボタン: ${input.actionId}`);

  // 伐採は、開く前に参加資格を確かめてから、trigger_id の期限内にモーダルを開く
  const checked = await checkCanAct(deps, input.userId, input.value);
  if (!checked) return;
  const { game, day, player } = checked;

  if (kind === "wood") {
    await deps.slack.openModal({ triggerId: input.triggerId, view: woodModal({ gameId: game.id, day: day.day }) });
    return;
  }
  await record(deps, game, day, player, newAction(deps, game, day, input.userId, kind, 0));
}

/** 伐採のモーダルの送信。もう一度、行動できるかを確かめる。 */
export async function handleWoodSubmit(deps: Deps, input: WoodSubmitInput): Promise<void> {
  if (!Number.isInteger(input.extra) || input.extra < 0 || input.extra > MAX_WOOD_EXTRA) {
    throw new Error(`追加の本数が範囲外: ${input.extra}`);
  }
  const checked = await checkCanAct(deps, input.userId, input.privateMetadata);
  if (!checked) return;
  const { game, day, player } = checked;
  await record(deps, game, day, player, newAction(deps, game, day, input.userId, "wood", input.extra as WoodExtra));
}

function newAction(deps: Deps, game: Game, day: Day, userId: string, kind: ActionKind, extra: WoodExtra): NewAction {
  const outcome = rollAction(kind, extra, game.weather[day.day - 1]!, deps.rng);
  return { userId, kind, isAuto: false, ...outcome, createdAt: deps.clock.now().toISOString() };
}

/** アクションの batch を書き、結果をスレッドに書き込んで、朝の投稿の数を最新にする。 */
async function record(deps: Deps, game: Game, day: Day, player: Player | null, action: NewAction): Promise<void> {
  // 表示名は、初めて参加するときだけ取得する
  const name = player?.displayName ?? (await deps.slack.getUserName(action.userId));
  const result = await deps.repo.recordAction(game.id, day.day, action, player ? null : { displayName: name });
  if (result.status === "already_acted") return tell(deps, action.userId, EPHEMERAL.alreadyActed);
  if (result.status === "closed") return tell(deps, action.userId, EPHEMERAL.closed);

  const lines: string[] = [];
  if (result.joined) {
    // 同時に参加した人がいても、batch の後に数えた人数から、その人の分の増え方を求める
    const n = await deps.repo.countPlayers(game.id);
    const now = startingSupply(n);
    const before = startingSupply(n - 1);
    lines.push(joinedText(name, now.food - before.food, now.water - before.water));
  }
  if (action.kind === "fish") lines.push(fishText(name, action.foodDelta));
  else if (action.kind === "water") lines.push(waterText(name, action.waterDelta));
  else {
    // 嵐の日は翌日が来ないので、「明日は行動できない」を出さない
    const showSickNote = !game.weather[day.day - 1]!.hurricane;
    lines.push(woodText(name, action.woodExtra ?? 0, action.woodDelta, action.bitten, showSickNote));
  }
  for (const text of lines) {
    await deps.slack.postMessage({ channel: deps.channelId, threadTs: day.morningTs ?? undefined, text });
  }
  await refreshMorning(deps, game.id, day);
}

/**
 * 朝の投稿を作り直して、今の在庫を出す。
 * 締め切りの書き換えをボタン付きの形で上書きしないよう、記録を読んだ後、更新の直前に phase を読み直す。
 * 同時に押されて更新の順が入れ替わっても、在庫は記録から求めるので、次の更新で正しい数に戻る。
 */
async function refreshMorning(deps: Deps, gameId: number, day: Day): Promise<void> {
  if (!day.morningTs) return;
  const records = (await deps.repo.loadRecords(gameId))!;
  const latest = (await deps.repo.getDay(gameId, day.day))!;
  const view = morningView(records, day.day, latest.phase === "action");
  await deps.slack.update({ channel: deps.channelId, ts: day.morningTs, ...morningMessage(view) });
}
