/** App Home の「ランキング・称号」と、その説明のモーダル。 */

import { MAX_WOOD_EXTRA } from "@/game/constants";
import {
  luckRanking,
  SURVIVAL_MIN_JOINED,
  survivalRanking,
  titleWinners,
  type PersonStats,
  type Place,
  type TitleKey,
  type TitleWinner,
} from "@/game/stats";
import { button, context, header, plain, section } from "@/slack/blocks";
import { ACTION_IDS, MODAL_IDS } from "@/slack/ids";
import type { HomeBlock, ModalView } from "@/slack/port";
import { plainSan } from "@/slack/wording";
import type { TableBlock, TableCell } from "slack-edge";
import { emojiText, ratio, text } from "./parts";

const RANKING_LABEL = { survival: "🏖 生存率ランキング", luck: "🍀 強運ランキング" } as const;

const RANKING_HELP: Record<keyof typeof RANKING_LABEL, string> = {
  survival: `脱出した回数 ÷ 参加した回数。${SURVIVAL_MIN_JOINED}回以上参加した人が対象で、同じ率なら参加の多い人が上。`,
  luck: "伐採でヘビに咬まれた回数が、確率どおりの場合よりどれだけ少ないか。「+1」なら1回少ない。",
};

/** 称号の記録の範囲。 */
type TitleScope = "game" | "total";

const TITLE_SCOPE_LABEL: Record<TitleScope, string> = { game: "🏅 称号（1ゲームの記録）", total: "🏅 称号（通算の記録）" };

interface Title {
  key: TitleKey;
  /** 「1ゲームの記録」か「通算の記録」か。 */
  scope: TitleScope;
  /** Slack での絵文字の名前。 */
  emoji: string;
  name: string;
  /** 記録の書き方。 */
  record: (value: number) => string;
  /** 説明のモーダルに出す説明。 */
  help: string;
}

/** 称号。画面の表にも説明のモーダルにも、この順に並べる。 */
const TITLES: readonly Title[] = [
  {
    key: "fishing",
    scope: "game",
    emoji: "fishing_pole_and_fish",
    name: "釣り名人",
    record: (n) => `食料${n}`,
    help: "1ゲームで集めた食料が一番多い人。",
  },
  { key: "water", scope: "game", emoji: "bucket", name: "水汲み名人", record: (n) => `水${n}`, help: "1ゲームで集めた水が一番多い人。" },
  { key: "wood", scope: "game", emoji: "axe", name: "きこり", record: (n) => `木材${n}`, help: "1ゲームで集めた木材が一番多い人。" },
  {
    key: "closestCall",
    scope: "game",
    emoji: "innocent",
    name: "九死に一生",
    record: (n) => `${n}票`,
    help: "脱落しなかった投票で、一番多くの票を集めた人。1回の投票の得票数で比べる。",
  },
  {
    key: "joined",
    scope: "total",
    emoji: "desert_island",
    name: "島の常連",
    record: (n) => `${n}回`,
    help: "ゲームに参加した回数が一番多い人。",
  },
  { key: "escaped", scope: "total", emoji: "canoe", name: "脱出王", record: (n) => `${n}回`, help: "島を脱出した回数が一番多い人。" },
  { key: "bitten", scope: "total", emoji: "snake", name: "ヘビの友", record: (n) => `${n}回`, help: "ヘビに咬まれた回数が一番多い人。" },
  {
    key: "votedOut",
    scope: "total",
    emoji: "ballot_box_with_ballot",
    name: "尊い犠牲",
    record: (n) => `${n}回`,
    help: "投票で脱落した回数が一番多い人。",
  },
  {
    key: "bigWins",
    scope: "total",
    emoji: "moneybag",
    name: "一攫千金",
    record: (n) => `${n}回`,
    help: `伐採で追加${MAX_WOOD_EXTRA}本に成功した回数が一番多い人。`,
  },
  {
    key: "firstActs",
    scope: "total",
    emoji: "sunrise",
    name: "一番乗り",
    record: (n) => `${n}回`,
    help: "その日最初にアクションした回数が一番多い人。",
  },
];

/** 該当する人がいないときに出す。 */
const NOBODY = "まだいない";

/** head を見出しにした表。長い名前の一覧は、セルの中で折り返す。 */
const table = (head: readonly string[], rows: TableCell[][]): TableBlock => {
  return { type: "table", rows: [head.map(text), ...rows], column_settings: head.map(() => ({ is_wrapped: true })) };
};

const rankingTable = <T extends PersonStats>(title: string, places: readonly Place<T>[], record: (p: T) => string): HomeBlock[] => {
  if (places.length === 0) return [header(title), section(NOBODY)];
  const rows = places.map(({ rank, people }) =>
    [`${rank}位`, people.map((p) => plainSan(p.name)).join(", "), record(people[0]!)].map(text),
  );
  return [header(title), table(["順位", "人", "記録"], rows)];
};

/** 称号の「人」と「記録」。同じ記録の人は全員出す。ゲームは記録に添え、人によって違うときだけ名前に添える。 */
const winnersCells = (winners: readonly TitleWinner[], record: (value: number) => string): [people: string, record: string] => {
  const [first] = winners;
  if (!first) return [NOBODY, "─"];
  const game = (w: TitleWinner) => (w.gameId === null ? "" : `（第${w.gameId}ゲーム）`);
  if (winners.every((w) => w.gameId === first.gameId))
    return [winners.map((w) => plainSan(w.name)).join(", "), record(first.value) + game(first)];
  return [winners.map((w) => plainSan(w.name) + game(w)).join(", "), record(first.value)];
};

export const rankingBlocks = (people: readonly PersonStats[]): HomeBlock[] => {
  const winners = titleWinners(people);
  // Slack は背の高い table の下の方の行を隠すので、称号は2つの表に分ける
  const titleTable = (scope: TitleScope): HomeBlock[] => {
    const rows = TITLES.filter((t) => t.scope === scope).map((t) => [
      emojiText(t.emoji, t.name),
      ...winnersCells(winners[t.key], t.record).map(text),
    ]);
    return [header(TITLE_SCOPE_LABEL[scope]), table(["称号", "人", "記録"], rows)];
  };
  return [
    ...rankingTable(RANKING_LABEL.survival, survivalRanking(people), (p) => ratio(p.escaped, p.joined, "回")),
    ...rankingTable(RANKING_LABEL.luck, luckRanking(people), (p) => `+${Number(p.luck.toFixed(1))}`),
    ...titleTable("game"),
    ...titleTable("total"),
    { type: "actions", elements: [button(ACTION_IDS.homeHelp, "ランキングと称号の説明を見る", "help")] },
  ];
};

/** ランキングと称号の説明。読むだけなので、送信ボタンは付けない。 */
export const homeHelpModal = (): ModalView => {
  const help = (label: string, text: string) => `*${label}*: ${text}`;
  const titles = (scope: TitleScope) =>
    section(
      TITLES.filter((t) => t.scope === scope)
        .map((t) => help(`:${t.emoji}: ${t.name}`, t.help))
        .join("\n"),
    );
  return {
    type: "modal",
    callback_id: MODAL_IDS.homeHelp,
    private_metadata: "",
    title: plain("ランキングと称号"),
    close: plain("閉じる"),
    blocks: [
      section([help(RANKING_LABEL.survival, RANKING_HELP.survival), help(RANKING_LABEL.luck, RANKING_HELP.luck)].join("\n")),
      titles("game"),
      titles("total"),
      context("どれも終わったゲームの記録です。bot が代行したアクションは数えません（参加と脱出の回数には入ります）。"),
    ],
  };
};
