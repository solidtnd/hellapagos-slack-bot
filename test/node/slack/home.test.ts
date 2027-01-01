import type { GameStats, MyStats, Trends } from "@/game/stats";
import { gamesBlocks } from "@/slack/home/games";
import { myBlocks } from "@/slack/home/me";
import { homeHelpModal, rankingBlocks } from "@/slack/home/ranking";
import { summaryBlocks } from "@/slack/home/summary";
import { trendsBlocks } from "@/slack/home/trends";
import { emptyHomeView, homeView } from "@/slack/home/view";
import { HOME_SCREENS } from "@/slack/ids";
import type { HomeBlock } from "@/slack/port";
import { gameStats, person } from "@test/node/helpers/stats";
import type { DataTableCell } from "slack-edge";
import { describe, expect, it } from "vitest";

/** 参加者のいた、脱出したゲーム。 */
const playedGame = (id: number, partial: Partial<GameStats> = {}): GameStats => {
  return gameStats(id, { players: 18, escaped: 14, food: 60, water: 70, wood: 92, rafts: 15, ...partial });
};

const GAMES = [
  playedGame(3, { startedOn: "2026-12-21", endedOn: "2027-01-06" }),
  playedGame(2, { outcome: "all_dead", days: 5, players: 11, escaped: 0, rafts: 3 }),
  playedGame(1, { outcome: "no_players", days: 6, players: 0, escaped: 0, food: 0, water: 0, wood: 0, rafts: 0 }),
];
const PEOPLE = [
  person("佐藤", {
    joined: 6,
    escaped: 5,
    extraTotal: 14,
    bitten: 1,
    bigWins: 1,
    firstActs: 9,
    bestFood: { value: 14, gameId: 5 },
    bestWood: { value: 12, gameId: 2 },
  }),
  person("鈴木", { joined: 3, escaped: 2, votedOut: 1, bestFood: { value: 14, gameId: 3 }, closestCall: { value: 4, gameId: 1 } }),
];
const ME: MyStats = { joined: 9, escaped: 5, votedOut: 2, food: 31, water: 28, wood: 22, bitten: 3 };
const TRENDS: Trends = {
  wood: [
    { extra: 0, tries: 88, safe: 88 },
    { extra: 3, tries: 41, safe: 19 },
  ],
  actions: [
    { kind: "fish", count: 410 },
    { kind: "wood", count: 296 },
  ],
  hurricaneDays: [{ day: 9, count: 3 }],
  votedOutDays: [
    { day: 3, count: 2 },
    { day: 12, count: 1 },
  ],
};
const NO_TRENDS: Trends = { wood: [], actions: [], hurricaneDays: [], votedOutDays: [] };

/** 表のセルの文字。絵文字の要素は「:名前:」にする。 */
const cellText = (cell: DataTableCell): string => {
  if (cell.type !== "rich_text") return "text" in cell ? cell.text! : "?";
  return cell.elements
    .flatMap((e) => (e.type === "rich_text_section" ? e.elements : []))
    .map((e) => (e.type === "emoji" ? `:${e.name}:` : e.type === "text" ? e.text : "?"))
    .join("");
};

/** ブロックの文字の部分をつなげる（表示の確認用）。 */
const textOf = (blocks: readonly HomeBlock[]): string => {
  return blocks
    .map((b) => {
      if (b.type === "section" && b.fields) return b.fields.map((f) => f.text.replace("\n", " ")).join("\n");
      if (b.type === "section" || b.type === "header") return b.text!.text;
      if (b.type === "context") return b.elements.map((e) => ("text" in e ? e.text : "")).join(" ");
      if (b.type === "actions")
        return b.elements.map((e) => (e.type === "button" ? `[${e.text.text}${e.style ? `:${e.style}` : ""}]` : "")).join(" ");
      if (b.type === "data_table" || b.type === "table") {
        const rows = b.rows.map((r) => r.map(cellText).join(" | "));
        return (b.type === "data_table" ? [b.caption, ...rows] : rows).join("\n");
      }
      if (b.type === "data_visualization") {
        const data = b.chart.type === "pie" ? b.chart.segments : b.chart.series[0]!.data;
        return `${b.title}（${b.chart.type}）: ${data.map((d) => `${d.label}=${d.value}`).join(" ")}`;
      }
      if (b.type === "layout") return b.rows.map((r) => textOf(r.items.map((i) => i.block as HomeBlock))).join("\n");
      return `未対応: ${b.type}`;
    })
    .join("\n");
};

const SCREENS: [name: string, HomeBlock[]][] = [
  ["みんなの記録", summaryBlocks(GAMES)],
  ["ランキング・称号", rankingBlocks(PEOPLE)],
  ["あなたの記録", myBlocks(ME)],
  ["傾向", trendsBlocks(TRENDS)],
  ["過去のゲーム", gamesBlocks(GAMES)],
];

describe("App Home の画面", () => {
  it.each(SCREENS)("%s", (_, blocks) => {
    expect(textOf(blocks)).toMatchSnapshot();
  });

  it("説明のモーダルは、ランキングと称号をすべて説明し、送信ボタンがない", () => {
    const modal = homeHelpModal();
    expect(modal.submit).toBeUndefined();
    expect(textOf(modal.blocks)).toMatchSnapshot();
  });

  it.each(HOME_SCREENS)("%s: 参加の案内と5つの切り替えボタンが上にあり、表示中の画面だけが primary になる", (screen) => {
    const [join, nav, ...rest] = homeView("C1", screen, summaryBlocks(GAMES)).blocks;
    expect(textOf([join!])).toBe("参加はこちらから：<#C1>");
    if (nav?.type !== "actions") throw new Error("切り替えボタンがない");
    const buttons = nav.elements.filter((e) => e.type === "button");
    expect(buttons.map((b) => b.value)).toEqual(HOME_SCREENS);
    expect(new Set(buttons.map((b) => b.action_id)).size).toBe(HOME_SCREENS.length);
    expect(buttons.filter((b) => b.style === "primary").map((b) => b.value)).toEqual([screen]);
    expect(rest).toEqual(summaryBlocks(GAMES));
  });

  it("終わったゲームがなければ、参加の案内と短い文だけを出す", () => {
    expect(textOf(emptyHomeView("C1").blocks)).toBe(
      "参加はこちらから：<#C1>\nまだ記録はありません。最初のゲームが終わると、ここに記録が載ります。",
    );
  });
});

describe("ランキングと称号の名前", () => {
  it("称号は、同じ記録の人を全員出す", () => {
    const people = Array.from({ length: 5 }, (_, i) => person(`P${i + 1}`, { escaped: 1 }));
    expect(textOf(rankingBlocks(people))).toContain(":canoe: 脱出王 | P1さん, P2さん, P3さん, P4さん, P5さん | 1回");
  });

  it("ランキングも、同じ順位の人を全員出す", () => {
    const people = Array.from({ length: 5 }, (_, i) => person(`P${i + 1}`, { joined: 3, escaped: 3 }));
    expect(textOf(rankingBlocks(people))).toContain("1位 | P1さん, P2さん, P3さん, P4さん, P5さん | 3/3回（100%）");
  });

  it("同じ記録でも、別々のゲームなら名前に、同じゲームなら記録にゲームを添える", () => {
    expect(textOf(rankingBlocks(PEOPLE))).toContain("佐藤さん（第5ゲーム）, 鈴木さん（第3ゲーム） | 食料14");
    const sameGame = ["A", "B"].map((name) => person(name, { bestWater: { value: 7, gameId: 2 } }));
    expect(textOf(rankingBlocks(sameGame))).toContain("Aさん, Bさん | 水7（第2ゲーム）");
  });

  it("名前を、mrkdwn として読まれない raw_text のセルだけに、そのままの文字で入れる", () => {
    const blocks = rankingBlocks([person("<!channel>", { joined: 3, extraTotal: 6, bestFood: { value: 1, gameId: 1 } })]);
    const cells = blocks.flatMap((b) => (b.type === "table" ? b.rows.flat() : [])).filter((c) => JSON.stringify(c).includes("channel"));
    // 生存率、強運、釣り名人、島の常連
    expect(cells).toHaveLength(4);
    expect(cells.every((c) => c.type === "raw_text" && c.text.startsWith("<!channel>さん"))).toBe(true);
    expect(JSON.stringify(blocks.filter((b) => b.type !== "table"))).not.toContain("channel");
  });

  it("該当者がいなければ「まだいない」と出す", () => {
    const text = textOf(rankingBlocks([]));
    expect(text.match(/まだいない/g)).toHaveLength(12);
  });
});

describe("記録が少ないとき", () => {
  it("参加者なしのゲームだけでも、NaN や空のグラフを出さない", () => {
    const games = [GAMES[2]!];
    const blocks = [...summaryBlocks(games), ...rankingBlocks([]), ...myBlocks(null), ...trendsBlocks(NO_TRENDS), ...gamesBlocks(games)];
    expect(JSON.stringify(blocks)).not.toMatch(/NaN|Infinity|null/);
    expect(JSON.stringify(blocks)).not.toContain("data_visualization");
    expect(textOf(summaryBlocks(games))).toContain("脱出成功率: まだない\n");
    expect(textOf(trendsBlocks(NO_TRENDS)).match(/まだ記録がない/g)).toHaveLength(4);
  });

  it("参加したことがない人には、記録がないことを伝える", () => {
    expect(textOf(myBlocks(null))).toContain("あなたの記録はまだありません");
  });
});

describe("過去のゲームの表", () => {
  it("201件あれば、200行と1行の2つの表に分ける", () => {
    const games = Array.from({ length: 201 }, (_, i) => playedGame(201 - i));
    const tables = gamesBlocks(games).filter((b) => b.type === "data_table");
    // 1行目は見出し
    expect(tables.map((t) => t.rows.length)).toEqual([201, 2]);
    expect(tables.map((t) => t.caption)).toEqual(["第2〜201ゲーム", "第1ゲーム"]);
  });
});
