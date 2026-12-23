/**
 * Slack からのボタンの押下とモーダルの送信（Interactivity）、App Home を開いたイベント（Events API）を受け取る。
 * slack-edge が署名を検証し、空の ack をすぐに返す。ハンドラーは lazy（waitUntil）で後から動かす。
 * ボタンの処理は D1 と Slack API を何度も呼び、3秒の期限を超えうるため。
 * lazy は ack より先に起動するので、ハンドラーの中で開くモーダルも trigger_id の期限に間に合う。
 */

import { systemClock } from "@/calendar";
import { createDeps } from "@/deps";
import type { AppEnv } from "@/env";
import { SlackApp } from "slack-edge";
import { handleActionButton, handleWoodSubmit } from "./handlers/action";
import { handleHome, handleHomeHelp } from "./handlers/home";
import { handleVoteButton, handleVoteSubmit } from "./handlers/vote";
import { ACTION_IDS, HOME_SCREENS, homeActionId, INPUT_IDS, MODAL_IDS } from "./ids";
import { WebApiSlack } from "./web-api";

const noop = () => Promise.resolve();

export const handleSlackRequest = (request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> => {
  const deps = () => createDeps(env, systemClock, new WebApiSlack(env.SLACK_BOT_TOKEN));
  const app = new SlackApp({
    env,
    // slack-edge は env に SLACK_APP_TOKEN があると Socket Mode になり、署名の検証をやめる。HTTP で受けるので常に検証させる
    socketMode: false,
    // ワークスペースは1つなので、トークンを問い合わせない（既定ではリクエストのたびに auth.test を呼ぶ）
    authorize: () => Promise.resolve({ botToken: env.SLACK_BOT_TOKEN, botId: "", botUserId: "", botScopes: [] }),
  });

  for (const actionId of [ACTION_IDS.fish, ACTION_IDS.water, ACTION_IDS.wood]) {
    app.action({ type: "button", action_id: actionId }, noop, async ({ payload }) => {
      const action = payload.actions[0]!;
      await handleActionButton(deps(), {
        userId: payload.user.id,
        actionId: action.action_id,
        value: action.value,
        triggerId: payload.trigger_id,
      });
    });
  }
  app.action({ type: "button", action_id: ACTION_IDS.vote }, noop, async ({ payload }) => {
    await handleVoteButton(deps(), { userId: payload.user.id, value: payload.actions[0]!.value, triggerId: payload.trigger_id });
  });

  // 空の ack でモーダルを閉じる。断りは、ハンドラーが本人だけのメッセージで伝える
  app.viewSubmission(MODAL_IDS.wood, noop, async ({ payload }) => {
    const { block, action } = INPUT_IDS.woodExtra;
    const extra = Number(payload.view.state.values[block]?.[action]?.selected_option?.value);
    await handleWoodSubmit(deps(), { userId: payload.user.id, privateMetadata: payload.view.private_metadata, extra });
  });
  app.viewSubmission(MODAL_IDS.vote, noop, async ({ payload }) => {
    const { block, action } = INPUT_IDS.voteTarget;
    const targetId = payload.view.state.values[block]?.[action]?.selected_option?.value ?? "";
    await handleVoteSubmit(deps(), { userId: payload.user.id, privateMetadata: payload.view.private_metadata, targetId });
  });

  // メッセージのタブを開いたときにも届く
  app.event("app_home_opened", async ({ payload }) => {
    if (payload.tab === "home") await handleHome(deps(), { userId: payload.user, screen: HOME_SCREENS[0] });
  });
  for (const screen of HOME_SCREENS) {
    app.action({ type: "button", action_id: homeActionId(screen) }, noop, async ({ payload }) => {
      await handleHome(deps(), { userId: payload.user.id, screen: payload.actions[0]!.value });
    });
  }
  app.action({ type: "button", action_id: ACTION_IDS.homeHelp }, noop, async ({ payload }) => {
    await handleHomeHelp(deps(), { triggerId: payload.trigger_id });
  });

  return app.run(request, ctx);
};
