/** App Home の記録ページ。1つの画面を開くたびに、上の案内と切り替えボタンも含めて全体を作り直す。 */

import { ACTION_KINDS, FIRST_HURRICANE_DAY, GAME_DAYS } from "@/game/constants";
import {
  luckRanking,
  summarizeGames,
  survivalRanking,
  titleWinners,
  type GameStats,
  type MyStats,
  type PersonStats,
  type Place,
  type TitleWinner,
  type Trends,
} from "@/game/stats";
import { ACTION_IDS, HOME_SCREENS, homeActionId, MODAL_IDS, type HomeScreen } from "@/slack/ids";
import {
  ACTION_LABEL,
  HOME_SCREEN_LABEL,
  HOME_TEXT,
  ICON,
  OUTCOME_LABEL,
  RANKING_HELP,
  RANKING_LABEL,
  san,
  TITLES,
} from "@/slack/messages";
import type { HomeBlock, HomeView, ModalView } from "@/slack/port";
import type { DataTableBlock, DataTableCell } from "slack-edge";
import { button, context, fields, header, plain, section } from "./parts";

/** 同じ順位の人のうち、名前を出す人数。残りは人数だけにする。 */
const NAMES_SHOWN = 3;

/** data_table に入る行数（見出しを除く）。 */
const TABLE_ROWS = 200;

/** 「7/11回（64%）」。 */
const ratio = (part: number, whole: number, unit: string): string => {
  return whole === 0 ? HOME_TEXT.notYet : `${part}/${whole}${unit}（${percent(part, whole)}%）`;
};

const percent = (part: number, whole: number): number => {
  return Math.round((part / whole) * 100);
};

const field = (label: string, value: string): string => {
  return `*${label}*\n${value}`;
};

const suppliesText = (s: { food: number; water: number; wood: number }): string => {
  return `${ICON.food}×${s.food}   ${ICON.water}×${s.water}   ${ICON.wood}×${s.wood}`;
};

/** 「Aさん, Bさん, Cさん ほか11人」。 */
const nameList = (names: readonly string[]): string => {
  const rest = names.length - NAMES_SHOWN;
  return names.slice(0, NAMES_SHOWN).join(", ") + (rest > 0 ? ` ほか${rest}人` : "");
};

// ---- 全体 ----

/** 画面の中身に、参加の案内と切り替えボタンを付ける。 */
export const homeView = (channelId: string, screen: HomeScreen, blocks: HomeBlock[]): HomeView => {
  return {
    type: "home",
    blocks: [
      section(HOME_TEXT.join(channelId)),
      {
        type: "actions",
        elements: HOME_SCREENS.map((s) => button(homeActionId(s), HOME_SCREEN_LABEL[s], s, s === screen ? "primary" : undefined)),
      },
      ...blocks,
    ],
  };
};

/** 終わったゲームがまだないときの表示。 */
export const emptyHomeView = (channelId: string): HomeView => {
  return { type: "home", blocks: [section(HOME_TEXT.join(channelId)), section(HOME_TEXT.noGames)] };
};

// ---- みんなの記録 ----

export const summaryBlocks = (games: readonly GameStats[]): HomeBlock[] => {
  const s = summarizeGames(games);
  return [
    header("🏝 みんなの記録"),
    fields([
      field("ゲーム数", `${s.games}回`),
      field("脱出成功率", ratio(s.escapedGames, s.played, "回")),
      field("全滅", `${s.allDead}回`),
      field("嵐で全員敗北", `${s.hurricaneLost}回`),
      field("最短の脱出", s.fastestEscape === null ? HOME_TEXT.notYet : `${s.fastestEscape}日`),
      field("いかだの席の最多", `${s.mostRafts}席`),
      field("1ゲームの最多参加", `${s.mostPlayers}人`),
      field("延べ人数（脱出/参加）", ratio(s.escaped, s.joined, "人")),
      field("集めた物資", suppliesText(s)),
    ]),
  ];
};

// ---- ランキング・称号 ----

const rankingSection = <T extends PersonStats>(title: string, places: readonly Place<T>[], record: (p: T) => string): HomeBlock => {
  const lines = places.map(({ rank, people }) => `${rank}位 ${nameList(people.map((p) => san(p.name)))} ─ ${record(people[0]!)}`);
  return section(field(title, lines.length > 0 ? lines.join("\n") : HOME_TEXT.nobody));
};

/** 1人なら「Aさん ─ 食料14（第5ゲーム）」。複数いるときはゲームが人によって違うので、名前に添える。 */
const winnersText = (winners: readonly TitleWinner[], record: (value: number) => string): string => {
  const [first] = winners;
  if (!first) return HOME_TEXT.nobody;
  const game = (w: TitleWinner) => (w.gameId === null ? "" : `（第${w.gameId}ゲーム）`);
  if (winners.length === 1) return `${san(first.name)} ─ ${record(first.value)}${game(first)}`;
  return `${nameList(winners.map((w) => san(w.name) + game(w)))} ─ ${record(first.value)}`;
};

export const rankingBlocks = (people: readonly PersonStats[]): HomeBlock[] => {
  const winners = titleWinners(people);
  return [
    header("🏆 ランキング"),
    { type: "actions", elements: [button(ACTION_IDS.homeHelp, HOME_TEXT.help, "help")] },
    rankingSection(RANKING_LABEL.survival, survivalRanking(people), (p) => ratio(p.escaped, p.joined, "回")),
    rankingSection(RANKING_LABEL.luck, luckRanking(people), (p) => `+${Number(p.luck.toFixed(1))}`),
    header("🏅 称号"),
    ...TITLES.map((t) => section(field(t.label, winnersText(winners[t.key], t.record)))),
  ];
};

/** ランキングと称号の説明。読むだけなので、送信ボタンは付けない。 */
export const homeHelpModal = (): ModalView => {
  const help = (label: string, text: string) => `*${label}*: ${text}`;
  return {
    type: "modal",
    callback_id: MODAL_IDS.homeHelp,
    private_metadata: "",
    title: plain("ランキングと称号"),
    close: plain("閉じる"),
    blocks: [
      section([help(RANKING_LABEL.survival, RANKING_HELP.survival), help(RANKING_LABEL.luck, RANKING_HELP.luck)].join("\n")),
      section(TITLES.map((t) => help(t.label, t.help)).join("\n")),
      context(HOME_TEXT.helpScope),
    ],
  };
};

// ---- あなたの記録 ----

export const myBlocks = (me: MyStats | null): HomeBlock[] => {
  const title = header("🙋 あなたの記録");
  if (!me) return [title, section(HOME_TEXT.noMyRecord)];
  return [
    title,
    fields([
      field("参加", `${me.joined}回`),
      field("脱出", ratio(me.escaped, me.joined, "回")),
      field("集めた物資", suppliesText(me)),
      field("ヘビに咬まれた", `${me.bitten}回`),
      field("投票で脱落", `${me.votedOut}回`),
    ]),
  ];
};

// ---- 傾向 ----

/** 棒グラフ。数える記録がなければ、空のグラフの代わりに文で伝える。 */
const barChart = (title: string, unit: string, bars: readonly { label: string; value: number }[], empty: boolean): HomeBlock => {
  if (empty) return section(field(title, HOME_TEXT.noTrend));
  return {
    type: "data_visualization",
    title,
    chart: {
      type: "bar",
      series: [{ name: unit, data: bars.map(({ label, value }) => ({ label, value })) }],
      axis_config: { categories: bars.map((b) => b.label), y_label: unit },
    },
  };
};

/** from 日目から GAME_DAYS 日目までの棒。記録のない日は0にする。 */
const dayBars = (counts: Trends["votedOutDays"], from: number): { label: string; value: number }[] => {
  return Array.from({ length: GAME_DAYS - from + 1 }, (_, i) => {
    const day = from + i;
    return { label: `${day}日目`, value: counts.find((c) => c.day === day)?.count ?? 0 };
  });
};

export const trendsBlocks = (trends: Trends): HomeBlock[] => {
  const { wood, actions, hurricaneDays, votedOutDays } = trends;
  const extraLabel = (extra: number) => `追加${extra}本`;
  return [
    header("📊 傾向"),
    barChart(
      "🪓 伐採で咬まれなかった割合",
      "%",
      wood.map((w) => ({ label: extraLabel(w.extra), value: percent(w.safe, w.tries) })),
      wood.length === 0,
    ),
    ...(wood.length > 0 ? [context(wood.map((w) => `${extraLabel(w.extra)}: ${ratio(w.safe, w.tries, "回")}`).join("\n"))] : []),
    barChart(
      "🎲 選ばれた行動",
      "回",
      ACTION_KINDS.map((kind) => ({ label: ACTION_LABEL[kind], value: actions.find((a) => a.kind === kind)?.count ?? 0 })),
      actions.length === 0,
    ),
    barChart("⛈ 嵐が来た日", "回", dayBars(hurricaneDays, FIRST_HURRICANE_DAY), hurricaneDays.length === 0),
    barChart("🗳 投票で脱落した日", "人", dayBars(votedOutDays, 1), votedOutDays.length === 0),
  ];
};

// ---- 過去のゲーム ----

const text = (value: string): DataTableCell => {
  return { type: "raw_text", text: value };
};

/** 表の見出しを押したときに、文字ではなく数の順に並べ替えられるセル。 */
const number = (value: number, label: string): DataTableCell => {
  return { type: "raw_number", value, text: label };
};

/** 「2026/12/01〜12/11」。文字の順に並べ替えても日付の順になるように、年から書いて桁をそろえる。 */
const period = (startedOn: string, endedOn: string): string => {
  const slash = (date: string) => date.replaceAll("-", "/");
  const sameYear = startedOn.slice(0, 4) === endedOn.slice(0, 4);
  return `${slash(startedOn)}〜${slash(sameYear ? endedOn.slice(5) : endedOn)}`;
};

const gamesTable = (games: readonly GameStats[]): DataTableBlock => {
  const newest = games[0]!.id;
  const oldest = games.at(-1)!.id;
  return {
    type: "data_table",
    caption: oldest === newest ? `第${newest}ゲーム` : `第${oldest}〜${newest}ゲーム`,
    page_size: 10,
    rows: [
      ["ゲーム", "期間", "結果", "日数", "脱出/参加", "いかだの席"].map(text),
      ...games.map((g) => [
        number(g.id, `第${g.id}ゲーム`),
        text(period(g.startedOn, g.endedOn)),
        text(OUTCOME_LABEL[g.outcome]),
        number(g.days, `${g.days}日`),
        text(`${g.escaped}/${g.players}人`),
        number(g.rafts, `${g.rafts}席`),
      ]),
    ],
  };
};

/** games は新しい順。 */
export const gamesBlocks = (games: readonly GameStats[]): HomeBlock[] => {
  const tables = Array.from({ length: Math.ceil(games.length / TABLE_ROWS) }, (_, i) =>
    gamesTable(games.slice(i * TABLE_ROWS, (i + 1) * TABLE_ROWS)),
  );
  return [header("📜 過去のゲーム"), ...tables];
};
