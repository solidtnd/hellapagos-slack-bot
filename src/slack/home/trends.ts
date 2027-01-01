/** App Home の「傾向」。 */

import { FIRST_HURRICANE_DAY, GAME_DAYS } from "@/game/constants";
import type { Trends } from "@/game/stats";
import { header, section } from "@/slack/blocks";
import type { HomeBlock } from "@/slack/port";
import { ACTION_LABEL, ACTION_NAME } from "@/slack/wording";
import type { DataVisualizationBlock } from "slack-edge";
import { field, HOME_SCREEN_LABEL, percent } from "./parts";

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
  return section(field(title, "まだ記録がない"));
};

/**
 * アクションの内訳の円グラフ。actions に1回もないアクションは入っていない（円グラフに0は渡せない）。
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
    wood: `${ACTION_LABEL.wood}で咬まれなかった割合`,
    actions: "🎲 選ばれたアクション",
    hurricane: "⛈ 嵐が来た日",
    votedOut: "🗳 投票で脱落した日",
  };
  return [
    header(`📊 ${HOME_SCREEN_LABEL.trends}`),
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
