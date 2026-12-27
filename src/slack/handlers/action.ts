/**
 * アクションボタンと伐採のモーダル。Slack のライブラリには依存せず、素のデータを受け取る。
 */

import type { Day, Game, Player } from "@/db/records";
import type { Deps } from "@/deps";
import { isWoodExtra, rollAction } from "@/game/actions";
import { LAST_JOIN_DAY, SUPPLY_PER_PLAYER, type ActionKind, type WoodExtra } from "@/game/constants";
import { whyCannotAct } from "@/game/players";
import { weatherOn } from "@/game/weather";
import { woodModal } from "@/slack/modals";
import { morningMessage, morningView } from "@/slack/posts/morning";
import { fishText, joinedText, waterText, woodText } from "@/slack/posts/thread";
import { currentDayOf } from "./current-day";
import { EPHEMERAL, tell } from "./reply";

interface ActionButtonInput {
  userId: string;
  kind: ActionKind;
  value: string;
  triggerId: string;
}
interface WoodSubmitInput {
  userId: string;
  privateMetadata: string;
  extra: number;
}

/** アクションする日と人。player は、未登録なら null。 */
interface Acting {
  game: Game;
  day: Day;
  player: Player | null;
}

const CANNOT_ACT_TEXT: Record<NonNullable<ReturnType<typeof whyCannotAct>>, string> = {
  eliminated: EPHEMERAL.eliminated,
  sick: EPHEMERAL.sick,
  acted: EPHEMERAL.alreadyActed,
};

/** アクションを断る文。アクションできるなら null。 */
const refusalText = (day: Day, player: Player | null, hasActed: boolean): string | null => {
  if (day.phase !== "action") return EPHEMERAL.closed;
  if (!player) return day.day > LAST_JOIN_DAY ? EPHEMERAL.lateJoin : null;
  const reason = whyCannotAct(player, day.day, hasActed);
  return reason && CANNOT_ACT_TEXT[reason];
};

/** アクションできるかを確かめる。だめなら本人に理由を伝えて null を返す。 */
const checkCanAct = async (deps: Deps, userId: string, encodedRef: string): Promise<Acting | null> => {
  const current = await currentDayOf(deps, userId, encodedRef);
  if (!current) return null;
  const { game, day } = current;
  const [player, hasActed] = await Promise.all([deps.repo.getPlayer(game.id, userId), deps.repo.hasActed(game.id, day.day, userId)]);
  const refusal = refusalText(day, player, hasActed);
  if (refusal) {
    await tell(deps, userId, refusal);
    return null;
  }
  return { game, day, player };
};

/** アクションボタン。釣りと水汲みはその場で判定し、伐採はモーダルを開く。 */
export const handleActionButton = async (deps: Deps, input: ActionButtonInput): Promise<void> => {
  // 伐採は、開く前に参加資格を確かめてから、trigger_id の期限内にモーダルを開く
  const acting = await checkCanAct(deps, input.userId, input.value);
  if (!acting) return;

  if (input.kind === "wood") {
    const { game, day } = acting;
    const { hurricane } = weatherOn(game.weather, day.day);
    await deps.slack.openModal({ triggerId: input.triggerId, view: woodModal({ gameId: game.id, day: day.day }, hurricane) });
    return;
  }
  await act(deps, acting, input.userId, input.kind, 0);
};

/** 伐採のモーダルの送信。もう一度、アクションできるかを確かめる。 */
export const handleWoodSubmit = async (deps: Deps, input: WoodSubmitInput): Promise<void> => {
  const { extra } = input;
  if (!isWoodExtra(extra)) throw new Error(`追加の本数が範囲外: ${extra}`);
  const acting = await checkCanAct(deps, input.userId, input.privateMetadata);
  if (!acting) return;
  await act(deps, acting, input.userId, "wood", extra);
};

/** アクションの結果を判定して記録し、結果をスレッドに書き込んで、朝の投稿の数を最新にする。 */
const act = async (deps: Deps, { game, day, player }: Acting, userId: string, kind: ActionKind, extra: WoodExtra): Promise<void> => {
  const weather = weatherOn(game.weather, day.day);
  const outcome = rollAction(kind, extra, weather, deps.rng);
  const action = { userId, kind, isAuto: false, ...outcome, createdAt: deps.clock.now().toISOString() };
  // 表示名は、初めて参加するときだけ取得する
  const name = player?.displayName ?? (await deps.slack.getUserName(userId));
  const result = await deps.repo.recordAction(game.id, day.day, action, player ? null : { displayName: name });
  if (result.status === "already_acted") return tell(deps, userId, EPHEMERAL.alreadyActed);
  if (result.status === "closed") return tell(deps, userId, EPHEMERAL.closed);

  const lines: string[] = [];
  if (result.joined) {
    lines.push(joinedText(name, SUPPLY_PER_PLAYER.food, SUPPLY_PER_PLAYER.water));
  }
  if (kind === "fish") lines.push(fishText(name, outcome.foodDelta));
  else if (kind === "water") lines.push(waterText(name, outcome.waterDelta));
  else {
    // 嵐の日は次の日が来ないので、「次の営業日の夕方まで動けない」を出さない
    lines.push(woodText(name, extra, outcome.woodDelta, outcome.bitten, !weather.hurricane));
  }
  for (const text of lines) {
    await deps.slack.postMessage({ channel: deps.channelId, threadTs: day.morningTs ?? undefined, text });
  }
  await refreshMorning(deps, game.id, day);
};

/**
 * 朝の投稿を作り直して、今の在庫を出す。
 * 締め切りの書き換えをボタン付きの形で上書きしないよう、記録を読んだ後、更新の直前に phase を読み直す。
 * 同時に押されて更新の順が入れ替わっても、在庫は記録から求めるので、次の更新で正しい数に戻る。
 */
const refreshMorning = async (deps: Deps, gameId: number, day: Day): Promise<void> => {
  if (!day.morningTs) return;
  const records = await deps.repo.loadRecords(gameId);
  const latest = (await deps.repo.getDay(gameId, day.day))!;
  const view = morningView(records, day.day, latest.phase === "action");
  await deps.slack.update({ channel: deps.channelId, ts: day.morningTs, ...morningMessage(view) });
};
