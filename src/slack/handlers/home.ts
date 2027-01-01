/**
 * App Home。Slack のライブラリには依存せず、素のデータを受け取る。
 */

import type { Deps } from "@/deps";
import { gamesBlocks } from "@/slack/home/games";
import { myBlocks } from "@/slack/home/me";
import { homeHelpModal, rankingBlocks } from "@/slack/home/ranking";
import { summaryBlocks } from "@/slack/home/summary";
import { trendsBlocks } from "@/slack/home/trends";
import { emptyHomeView, homeView } from "@/slack/home/view";
import type { HomeScreen } from "@/slack/ids";
import type { HomeBlock } from "@/slack/port";

interface HomeInput {
  userId: string;
  screen: HomeScreen;
}

/** その画面に要る記録だけを読む。 */
const screenBlocks = async (deps: Deps, screen: HomeScreen, userId: string): Promise<HomeBlock[]> => {
  switch (screen) {
    case "summary":
      return summaryBlocks(await deps.stats.games());
    case "ranking":
      return rankingBlocks(await deps.stats.people());
    case "me":
      return myBlocks(await deps.stats.person(userId));
    case "trends":
      return trendsBlocks(await deps.stats.trends());
    case "games":
      return gamesBlocks(await deps.stats.games());
  }
};

/** 開いた人のホームを、その画面にする。 */
export const handleHome = async (deps: Deps, input: HomeInput): Promise<void> => {
  const { userId, screen } = input;
  // D1 との往復を待つ時間を1回分で済ませるため、終わったゲームの有無を待たずに、画面の記録も同時に読む
  const [hasFinishedGame, blocks] = await Promise.all([deps.stats.hasFinishedGame(), screenBlocks(deps, screen, userId)]);
  const view = hasFinishedGame ? homeView(deps.channelId, screen, blocks) : emptyHomeView(deps.channelId);
  await deps.slack.publishHome({ userId, view });
};

/** 「ランキングと称号の説明を見る」。 */
export const handleHomeHelp = async (deps: Deps, input: { triggerId: string }): Promise<void> => {
  await deps.slack.openModal({ triggerId: input.triggerId, view: homeHelpModal() });
};
