import { LAST_JOIN_DAY, WOOD_PER_SEAT } from "../../game/constants";
import type { Stock } from "../../game/state";
import { hurricaneCapacity } from "../../game/survival";
import type { Weather } from "../../game/weather";
import { ACTION_IDS, encodeDayRef } from "../ids";
import { ACTION_LABEL, EVENING_TIME, ICON, weatherLabel } from "../messages";
import type { Block, Message } from "../port";
import { button, context, divider, eliminatedNames, fields, gameTitle, header, section } from "./parts";

export type MorningView = {
  gameId: number;
  day: number;
  weather: Weather;
  /** 朝の時点の在庫（前の日までの記録）。 */
  morningStock: Stock;
  /** 今の在庫（その日の参加とアクションを含む）。行動のたびに投稿を作り直して反映する。 */
  stock: Stock;
  /** 生存している住人。sick は前の日に咬まれた人（今日は行動できない）。 */
  alive: { name: string; sick: boolean }[];
  eliminated: { name: string; day: number }[];
  /** false なら受付終了の形（ボタンなし）。17:00 に書き換える。 */
  open: boolean;
};

/** 朝から増えた分。「朝から+4」。変わっていなければ空。 */
function sinceMorning(now: number, morning: number, unit = ""): string {
  const diff = now - morning;
  if (diff === 0) return "";
  return `朝から${diff > 0 ? "+" : ""}${diff}${unit}`;
}

/**
 * 括弧に入れる。空なら括弧も付けない。
 * 前に空白を入れる。太字の閉じる * の直後が全角の括弧だと、Slack が太字と認識せず * がそのまま見えるため。
 */
function paren(...notes: string[]): string {
  const text = notes.filter((n) => n !== "").join("、");
  return text === "" ? "" : ` （${text}）`;
}

function stockFields(view: MorningView): Block {
  const { stock, morningStock: m } = view;
  return fields([
    `${ICON.food} 食料 *${stock.food}*${paren(sinceMorning(stock.food, m.food))}`,
    `${ICON.water} 水 *${stock.water}*${paren(sinceMorning(stock.water, m.water))}`,
    `${ICON.raft} いかだ *${stock.rafts}席*${paren(`${ICON.wood} ${stock.woodProgress}/${WOOD_PER_SEAT}`, sinceMorning(stock.wood, m.wood, "本"))}`,
    `${ICON.people} 生存者 *${view.alive.length}人*`,
  ]);
}

/** 夕方の見通し。生存者と在庫を比べた結果を出し、自分で計算しなくて済むようにする。 */
function outlook(view: MorningView): string {
  const s = view.alive.length;
  const { stock } = view;
  if (view.weather.hurricane) {
    const k = Math.min(hurricaneCapacity(stock), s);
    const mark = k >= s ? "✅ 全員が乗れる" : `⚠️ ${s - k}人が乗れない`;
    return `*夕方の出航:* 乗れるのは ${k} / ${s}人　${mark}`;
  }
  const short = [
    ...(stock.food < s ? [`${ICON.food}あと ${s - stock.food}`] : []),
    ...(stock.water < s ? [`${ICON.water}あと ${s - stock.water}`] : []),
  ];
  const mark = short.length === 0 ? "✅ 足りている" : `⚠️ 足りない（${short.join("、")}）`;
  return [
    `*夕方の消費:* ${ICON.food}-${s}・${ICON.water}-${s}　${mark}`,
    `*脱出の条件:* ${ICON.raft}${s}席・${ICON.food}${s * 2}・${ICON.water}${s * 2} が必要（夕方の消費の分を含む）`,
  ].join("\n");
}

function rosterText(view: MorningView): string {
  const alive = view.alive.map((p) => `${p.name}さん${p.sick ? ICON.sick : ""}`).join(", ");
  const lines = [`*生存者:* ${alive}`, `*脱落者:* ${eliminatedNames(view.eliminated)}`];
  if (view.alive.some((p) => p.sick)) lines.push(`${ICON.sick} はヘビの毒で今日は行動できない`);
  return lines.join("\n");
}

/** 朝の投稿（スレッドの親）。行動のたびと 17:00 に、同じ形で作り直す。 */
export function morningMessage(view: MorningView): Message {
  const ref = encodeDayRef({ gameId: view.gameId, day: view.day });
  const joinNote = view.day <= LAST_JOIN_DAY ? `途中参加は ${LAST_JOIN_DAY}日目まで（ボタンを押すと参加）` : "途中参加は締め切りました";

  const blocks: Block[] = [header(`${gameTitle(view.gameId)} ─ ${view.day}日目`), section(weatherLabel(view.weather)), divider];
  if (view.alive.length === 0) {
    blocks.push(section("まだ誰も島に流れ着いていない。"));
  } else {
    blocks.push(stockFields(view), section(outlook(view)), context(rosterText(view)));
  }
  blocks.push(divider);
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
      context(`受付は ${EVENING_TIME} まで ／ ${joinNote}`),
    );
  } else {
    blocks.push(context("🔒 今日のアクションの受付は終了しました"));
  }
  return { text: `${gameTitle(view.gameId)} ${view.day}日目の朝`, blocks };
}
