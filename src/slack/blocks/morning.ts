import { LAST_JOIN_DAY } from "../../game/constants";
import type { Stock } from "../../game/state";
import type { Weather } from "../../game/weather";
import { ACTION_IDS, encodeDayRef } from "../ids";
import { ACTION_LABEL, ICON, weatherLabel } from "../messages";
import type { Message } from "../port";
import { button, context, divider, eliminatedNames, gameTitle, header, section, stockLine } from "./parts";

export type MorningView = {
  gameId: number;
  day: number;
  weather: Weather;
  stock: Stock;
  /** 生存している住人。sick は前の日に咬まれた人（今日は行動できない）。 */
  alive: { name: string; sick: boolean }[];
  eliminated: { name: string; day: number }[];
  /** false なら受付終了の形（ボタンなし）。17:00 に書き換える。 */
  open: boolean;
};

/** 朝の投稿（スレッドの親）。 */
export function morningMessage(view: MorningView): Message {
  const ref = encodeDayRef({ gameId: view.gameId, day: view.day });
  const aliveText = view.alive.length === 0 ? "まだ誰も流れ着いていない" : view.alive.map((p) => `${p.name}さん${p.sick ? ICON.sick : ""}`).join(", ");
  const joinNote = view.day <= LAST_JOIN_DAY ? `途中参加は ${LAST_JOIN_DAY}日目まで（ボタンを押すと参加）` : "途中参加は締め切りました";

  const blocks: Message["blocks"] = [
    header(`${gameTitle(view.gameId)} ─ ${view.day}日目`),
    section(`*天気:* ${weatherLabel(view.weather)}`),
    divider,
    section(`${stockLine(view.stock)}\n生存 ${view.alive.length}人`),
    divider,
    section(`*参加者:* ${aliveText}\n*脱落者:* ${eliminatedNames(view.eliminated)}`),
    divider,
  ];
  if (view.open) {
    blocks.push(
      {
        type: "actions",
        elements: [
          button(ACTION_IDS.fish, ACTION_LABEL.fish, ref),
          button(ACTION_IDS.water, ACTION_LABEL.water, ref),
          button(ACTION_IDS.wood, ACTION_LABEL.wood, ref),
        ],
      },
      context(`受付は 17:00 まで ／ ${joinNote}`),
    );
  } else {
    blocks.push(context("🔒 今日のアクションの受付は終了しました"));
  }
  return { text: `${gameTitle(view.gameId)} ${view.day}日目の朝`, blocks };
}
