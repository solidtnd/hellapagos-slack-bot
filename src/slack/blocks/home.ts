/** App Home の記録ページ。1つの画面を開くたびに、上の案内と切り替えボタンも含めて全体を作り直す。 */

import { FIRST_HURRICANE_DAY, GAME_DAYS } from "@/game/constants";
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
  ACTION_NAME,
  HOME_SCREEN_LABEL,
  HOME_TEXT,
  ICON,
  OUTCOME_LABEL,
  RANKING_HELP,
  RANKING_LABEL,
  TITLE_SCOPE_LABEL,
  TITLES,
  type TitleScope,
} from "@/slack/messages";
import type { HomeBlock, HomeView, ModalView } from "@/slack/port";
import type { DataTableBlock, DataVisualizationBlock, LayoutBlock, TableBlock, TableRawNumberCell, TableRawTextCell } from "slack-edge";
import { button, context, header, plain, section } from "./parts";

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

/** 表のセルに入れる人の呼び名。セルの文字はそのまま表示されるので、san のように実体参照にはしない。 */
const cellName = (p: { name: string }): string => {
  return `${p.name}さん`;
};

const text = (value: string): TableRawTextCell => {
  return { type: "raw_text", text: value };
};

/** 1行目を見出しにした表。長い名前の一覧は、セルの中で折り返す。 */
const table = (rows: readonly (readonly string[])[]): TableBlock => {
  return { type: "table", rows: rows.map((r) => r.map(text)), column_settings: rows[0]!.map(() => ({ is_wrapped: true })) };
};

/** 見出しと、その下に並べる行のまとまり。 */
interface Group {
  title: string;
  lines: string[];
}

/**
 * まとまりを、1行に3つまで横に並べる。スマホでは縦に並ぶ。
 * PC では全体の幅に上限があり、3つ並べると1つに全角で14文字ほどしか入らないので、行は短く書く。
 * layout を表示できない古いアプリには、同じ文を縦に並べて出す。
 */
const columns = (label: string, rows: readonly (readonly Group[])[]): LayoutBlock => {
  const sections = rows.map((groups) => groups.map((g) => section(field(g.title, g.lines.join("\n")))));
  return { type: "layout", label, rows: sections.map((s) => ({ items: s.map((block) => ({ block })) })), fallback: sections.flat() };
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
    columns("みんなの記録", [
      [
        {
          title: "成績",
          lines: [
            `ゲーム数: ${s.games}回`,
            `脱出成功率: ${ratio(s.escapedGames, s.played, "回")}`,
            `延べ脱出: ${ratio(s.escaped, s.joined, "人")}`,
          ],
        },
        {
          title: "結末",
          lines: [
            `最短の脱出: ${s.fastestEscape === null ? HOME_TEXT.notYet : `${s.fastestEscape}日`}`,
            `全滅: ${s.allDead}回`,
            `嵐で全員敗北: ${s.hurricaneLost}回`,
          ],
        },
        { title: "1ゲームの最多", lines: [`いかだの席: ${s.mostRafts}席`, `参加: ${s.mostPlayers}人`] },
      ],
      [{ title: "集めた物資", lines: [suppliesText(s)] }],
    ]),
  ];
};

// ---- ランキング・称号 ----

const rankingTable = <T extends PersonStats>(title: string, places: readonly Place<T>[], record: (p: T) => string): HomeBlock[] => {
  if (places.length === 0) return [header(title), section(HOME_TEXT.nobody)];
  const rows = places.map(({ rank, people }) => [`${rank}位`, people.map(cellName).join(", "), record(people[0]!)]);
  return [header(title), table([["順位", "人", "記録"], ...rows])];
};

/** 称号の「人」と「記録」。同じ記録の人は全員出す。ゲームは記録に添え、人によって違うときだけ名前に添える。 */
const winnersCells = (winners: readonly TitleWinner[], record: (value: number) => string): [people: string, record: string] => {
  const [first] = winners;
  if (!first) return [HOME_TEXT.nobody, "─"];
  const game = (w: TitleWinner) => (w.gameId === null ? "" : `（第${w.gameId}ゲーム）`);
  if (winners.every((w) => w.gameId === first.gameId)) return [winners.map(cellName).join(", "), record(first.value) + game(first)];
  return [winners.map((w) => cellName(w) + game(w)).join(", "), record(first.value)];
};

export const rankingBlocks = (people: readonly PersonStats[]): HomeBlock[] => {
  const winners = titleWinners(people);
  // Slack は背の高い table の下の方の行を隠すので、称号は2つの表に分ける
  const titleTable = (scope: TitleScope): HomeBlock[] => {
    const rows = TITLES.filter((t) => t.scope === scope).map((t) => [t.label, ...winnersCells(winners[t.key], t.record)]);
    return [header(TITLE_SCOPE_LABEL[scope]), table([["称号", "人", "記録"], ...rows])];
  };
  return [
    ...rankingTable(RANKING_LABEL.survival, survivalRanking(people), (p) => ratio(p.escaped, p.joined, "回")),
    ...rankingTable(RANKING_LABEL.luck, luckRanking(people), (p) => `+${Number(p.luck.toFixed(1))}`),
    ...titleTable("game"),
    ...titleTable("total"),
    { type: "actions", elements: [button(ACTION_IDS.homeHelp, HOME_TEXT.help, "help")] },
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
    columns("あなたの記録", [
      [
        { title: "参加・脱出", lines: [`参加: ${me.joined}回`, `脱出: ${ratio(me.escaped, me.joined, "回")}`] },
        { title: "集めた物資", lines: [suppliesText(me)] },
        { title: "災難", lines: [`ヘビに咬まれた: ${me.bitten}回`, `投票で脱落: ${me.votedOut}回`] },
      ],
    ]),
  ];
};

// ---- 傾向 ----

interface Bar {
  label: string;
  value: number;
}

/** 棒グラフ。name は、棒の数が何を表すか。凡例に出る。 */
const barChart = (title: string, name: string, bars: readonly Bar[]): DataVisualizationBlock => {
  return {
    type: "data_visualization",
    title,
    chart: { type: "bar", series: [{ name, data: [...bars] }], axis_config: { categories: bars.map((b) => b.label) } },
  };
};

/** 数える記録がないときに、空のグラフの代わりに出す文。 */
const noTrend = (title: string): HomeBlock => {
  return section(field(title, HOME_TEXT.noTrend));
};

/**
 * 行動の内訳の円グラフ。actions に1回もない行動は入っていない（円グラフに0は渡せない）。
 * スマホ版の Slack では凡例の文字が絵文字ごと化けることがあるので、凡例には絵文字を入れない。
 */
const actionTrend = (title: string, actions: Trends["actions"]): DataVisualizationBlock => {
  const segments = actions.map((a) => ({ label: `${ACTION_NAME[a.kind]} ${a.count}回`, value: a.count }));
  return { type: "data_visualization", title, chart: { type: "pie", segments } };
};

/** from 日目から GAME_DAYS 日目までの棒。記録のない日は0にする。 */
const dayBars = (counts: Trends["votedOutDays"], from: number): Bar[] => {
  return Array.from({ length: GAME_DAYS - from + 1 }, (_, i) => {
    const day = from + i;
    return { label: `${day}日目`, value: counts.find((c) => c.day === day)?.count ?? 0 };
  });
};

export const trendsBlocks = (trends: Trends): HomeBlock[] => {
  const { wood, actions, hurricaneDays, votedOutDays } = trends;
  const title = {
    wood: "🪓 伐採で咬まれなかった割合",
    actions: "🎲 選ばれたアクション",
    hurricane: "⛈ 嵐が来た日",
    votedOut: "🗳 投票で脱落した日",
  };
  return [
    header("📊 傾向"),
    wood.length > 0
      ? barChart(
          title.wood,
          "咬まれなかった割合（%）",
          wood.map((w) => ({ label: `追加${w.extra}本`, value: percent(w.safe, w.tries) })),
        )
      : noTrend(title.wood),
    actions.length > 0 ? actionTrend(title.actions, actions) : noTrend(title.actions),
    hurricaneDays.length > 0
      ? barChart(title.hurricane, "嵐が来た回数", dayBars(hurricaneDays, FIRST_HURRICANE_DAY))
      : noTrend(title.hurricane),
    votedOutDays.length > 0 ? barChart(title.votedOut, "脱落した人数", dayBars(votedOutDays, 1)) : noTrend(title.votedOut),
  ];
};

// ---- 過去のゲーム ----

/** 表の見出しを押したときに、文字ではなく数の順に並べ替えられるセル。 */
const number = (value: number, label: string): TableRawNumberCell => {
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
