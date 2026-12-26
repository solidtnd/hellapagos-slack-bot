/** App Home の全体。1つの画面を開くたびに、上の案内と切り替えボタンも含めて全体を作り直す。 */

import { button, section } from "@/slack/blocks";
import { HOME_SCREENS, homeActionId, type HomeScreen } from "@/slack/ids";
import type { HomeBlock, HomeView } from "@/slack/port";
import { HOME_SCREEN_LABEL } from "./parts";

const joinText = (channelId: string): string => `参加はこちらから：<#${channelId}>`;

/** 画面の中身に、参加の案内と切り替えボタンを付ける。 */
export const homeView = (channelId: string, screen: HomeScreen, blocks: HomeBlock[]): HomeView => {
  return {
    type: "home",
    blocks: [
      section(joinText(channelId)),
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
  return {
    type: "home",
    blocks: [section(joinText(channelId)), section("まだ記録はありません。最初のゲームが終わると、ここに記録が載ります。")],
  };
};
