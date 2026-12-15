import type { SlackPort } from "./port";

/** Slack との接続までの仮の SlackPort。MOCK でないときに投稿しようとしたら、はっきり失敗させる。 */
export const unconnectedSlack: SlackPort = {
  postMessage: notConnected,
  update: notConnected,
  postEphemeral: notConnected,
  openModal: notConnected,
  getUserName: notConnected,
};

async function notConnected(): Promise<never> {
  throw new Error("Slack との接続はまだ実装していません。ローカルでは MOCK=1 でモックを使ってください。");
}
