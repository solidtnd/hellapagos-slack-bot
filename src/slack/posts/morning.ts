/** 朝の投稿（スレッドの親）。 */

import type { GameRecords } from "@/db/records";
import { LAST_JOIN_DAY, VOYAGE_SUPPLY, WOOD_PER_SEAT } from "@/game/constants";
import { isSickOn, survivorsOnDay } from "@/game/players";
import { morningStock, shortage, stockBeforeConsumption, type Stock } from "@/game/stock";
import { hurricaneCapacity } from "@/game/survival";
import { weatherOn, type Weather } from "@/game/weather";
import { button, context, divider, fields, header, plain, section } from "@/slack/blocks";
import { ACTION_IDS, encodeDayRef } from "@/slack/ids";
import type { Block, ButtonElement, Message } from "@/slack/port";
import { ACTION_LABEL, EVENING_TIME, ICON, san } from "@/slack/wording";
import { eliminatedList, eliminatedNames, postTitle, type Eliminated } from "./parts";

interface MorningView {
  gameId: number;
  day: number;
  weather: Weather;
  /** 朝の時点の在庫（前の日までの記録）。 */
  morningStock: Stock;
  /** 今の在庫（その日の参加とアクションを含む）。アクションのたびに投稿を作り直して反映する。 */
  stock: Stock;
  /** 生存している参加者。sick は前の日に咬まれた人（今日はアクションできない）。 */
  alive: { name: string; sick: boolean }[];
  eliminated: Eliminated[];
  /** 今日アクションできる人（病気の人を除く生存者）の数と、そのうちアクションを済ませた人の数。 */
  canAct: number;
  acted: number;
  /** false なら受付終了の形（ボタンなし）。17:00 に書き換える。 */
  open: boolean;
}

/**
 * 朝の投稿の値。名簿はその日の朝の時点のもの（今の status ではない）。
 * 夕方や締め切りで投稿を書き換えても、その日の朝にいた人をそのまま載せる。
 * ただし、その日に流れ着いた人は名簿に加え、在庫はその日のアクションまでを含めた今の数にする。
 * その日の代行は在庫に含めない。代行の分は夕方の投稿にまとめて出し、朝の投稿はスレッドの結果と数を合わせる。
 */
export const morningView = (records: GameRecords, day: number, open: boolean): MorningView => {
  const { game, players } = records;
  const alive = survivorsOnDay(players, day);
  const canAct = alive.filter((p) => !isSickOn(p, day));
  const actedIds = new Set(records.actions.filter((a) => a.day === day && !a.isAuto).map((a) => a.userId));
  return {
    gameId: game.id,
    day,
    weather: weatherOn(game.weather, day),
    morningStock: morningStock(records, day),
    stock: stockBeforeConsumption({ ...records, actions: records.actions.filter((a) => !(a.day === day && a.isAuto)) }, day),
    alive: alive.map((p) => ({ name: p.displayName, sick: isSickOn(p, day) })),
    eliminated: eliminatedList(players, day),
    canAct: canAct.length,
    acted: canAct.filter((p) => actedIds.has(p.userId)).length,
    open,
  };
};

const weatherLabel = (weather: Weather): string => {
  const water = weather.water === 0 ? "水汲みでは水が得られない" : `水汲みで ${ICON.water}+${weather.water}`;
  if (weather.hurricane) {
    return `⛈ *嵐が来る！* 夕方に出航。乗れるのは、席と ${ICON.food}×${VOYAGE_SUPPLY}・${ICON.water}×${VOYAGE_SUPPLY} がそろった人数まで ─ ${water}`;
  }
  const name = { 0: "☀️ 快晴", 1: "🌦 小雨", 2: "🌧 雨", 3: "☔ 大雨" }[weather.water];
  return `${name} ─ ${water}`;
};

/** 朝から増えた分。「朝から+4」。変わっていなければ空。 */
const sinceMorning = (now: number, morning: number, unit = ""): string => {
  const diff = now - morning;
  if (diff === 0) return "";
  return `朝から${diff > 0 ? "+" : ""}${diff}${unit}`;
};

/**
 * 括弧に入れる。空なら括弧も付けない。
 * 前に空白を入れる。太字の閉じる * の直後が全角の括弧だと、Slack が太字と認識せず * がそのまま見えるため。
 */
const paren = (...notes: string[]): string => {
  const text = notes.filter((n) => n !== "").join("、");
  return text === "" ? "" : ` （${text}）`;
};

/** 在庫の欄。絵文字が何を表すかをここで分かるようにするため、食料と水にも言葉を付ける。 */
const stockFields = (view: MorningView): Block => {
  const { stock, morningStock: m } = view;
  return fields([
    `${ICON.food} 食料 *×${stock.food}*${paren(sinceMorning(stock.food, m.food))}`,
    `${ICON.water} 水 *×${stock.water}*${paren(sinceMorning(stock.water, m.water))}`,
    `${ICON.raft} いかだの席 *${stock.rafts}*${paren(`${ICON.wood} ${stock.woodProgress}/${WOOD_PER_SEAT}`, sinceMorning(stock.wood, m.wood, "本"))}`,
    `${ICON.people} 生存者 *${view.alive.length}*`,
  ]);
};

/** 見通しと結果（✅ / ⚠️）の区切りの全角の空白。 */
const GAP = "　";

/** 夕方の見通し。生存者と在庫を比べた結果を出し、自分で計算しなくて済むようにする。 */
const outlook = (view: MorningView): string => {
  const s = view.alive.length;
  const { stock } = view;
  if (view.weather.hurricane) {
    const k = Math.min(hurricaneCapacity(stock), s);
    const mark = k >= s ? "✅ 全員が乗れる" : `⚠️ ${s - k}人が乗れない`;
    return `*夕方の出航:* 乗れるのは ${k} / ${s}人${GAP}${mark}`;
  }
  const short = shortage(stock, s);
  const notes = [
    ...(short.food > 0 ? [`${ICON.food}あと ${short.food}`] : []),
    ...(short.water > 0 ? [`${ICON.water}あと ${short.water}`] : []),
  ];
  const mark = notes.length === 0 ? "✅ 足りている" : `⚠️ 足りない（${notes.join("、")}）`;
  return [
    `*夕方の消費:* ${ICON.food}-${s}・${ICON.water}-${s}${GAP}${mark}`,
    `*脱出に必要:* ${ICON.raft} いかだの席 ${s}・${ICON.food}×${s * VOYAGE_SUPPLY}・${ICON.water}×${s * VOYAGE_SUPPLY}`,
  ].join("\n");
};

const rosterText = (view: MorningView): string => {
  const alive = view.alive.map((p) => `${san(p.name)}${p.sick ? ICON.sick : ""}`).join(", ");
  const lines = [`*生存者:* ${alive}`, `*脱落者:* ${eliminatedNames(view.eliminated)}`];
  if (view.alive.some((p) => p.sick)) lines.push(`${ICON.sick} はヘビの毒で今日はアクションできない`);
  return lines.join("\n");
};

/** 快晴の日の水汲みは何も得られず、取り消しもできないので、押したときに確かめる。 */
const NO_WATER_CONFIRM: ButtonElement["confirm"] = {
  title: plain("水は得られません"),
  text: plain("今日は快晴なので、水汲みをしても水は得られません。それでも今日のアクションを使いますか？"),
  confirm: plain("水汲みに行く"),
  deny: plain("やめる"),
};

/** 朝の投稿。アクションのたびと 17:00 に、同じ形で作り直す。 */
export const morningMessage = (view: MorningView): Message => {
  const ref = encodeDayRef({ gameId: view.gameId, day: view.day });
  const joinNote = view.day <= LAST_JOIN_DAY ? `途中参加は ${LAST_JOIN_DAY}日目まで（ボタンを押すと参加）` : "途中参加は締め切りました";
  const actedNote = view.canAct > 0 ? `アクション済み ${view.acted} / ${view.canAct}人 ／ ` : "";

  const title = postTitle(view.gameId, `${view.day}日目の朝`);
  const blocks: Block[] = [header(title), section(weatherLabel(view.weather)), divider];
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
          button(ACTION_IDS.water, ACTION_LABEL.water, ref, undefined, view.weather.water === 0 ? NO_WATER_CONFIRM : undefined),
          button(ACTION_IDS.wood, ACTION_LABEL.wood, ref),
        ],
      },
      context(`${actedNote}受付は ${EVENING_TIME} まで ／ ${joinNote}`),
    );
  } else {
    blocks.push(context("🔒 今日のアクションの受付は終了しました"));
  }
  return { text: title, blocks };
};
