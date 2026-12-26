import { SlackAPIClient, SlackAPIError, type HomeTabView } from "slack-edge";
import type { HomeView, Message, ModalView, SlackPort } from "./port";

/** SlackPort を、本物の Slack Web API で実装する。Slack が ok: false を返すと、SlackAPIError が投げられる。 */
export class WebApiSlack implements SlackPort {
  private readonly client: SlackAPIClient;

  constructor(botToken: string) {
    this.client = new SlackAPIClient(botToken);
  }

  async postMessage(args: { channel: string; threadTs?: string } & Message): Promise<{ ts: string }> {
    const { ts } = await this.client.chat.postMessage({
      channel: args.channel,
      thread_ts: args.threadTs,
      text: args.text,
      blocks: args.blocks,
    });
    if (!ts) throw new Error("chat.postMessage の返事に ts がない");
    return { ts };
  }

  async update(args: { channel: string; ts: string } & Message): Promise<void> {
    try {
      await this.client.chat.update({ channel: args.channel, ts: args.ts, text: args.text, blocks: args.blocks });
    } catch (e) {
      // 消された投稿は、何度やり直しても書き換えられない。失敗にすると、定時処理が毎回ここで止まり、後の投稿が出なくなる
      if (!(e instanceof SlackAPIError && e.error === "message_not_found")) throw e;
    }
  }

  async postEphemeral(args: { channel: string; user: string } & Message): Promise<void> {
    await this.client.chat.postEphemeral({ channel: args.channel, user: args.user, text: args.text, blocks: args.blocks });
  }

  async openModal(args: { triggerId: string; view: ModalView }): Promise<void> {
    await this.client.views.open({ trigger_id: args.triggerId, view: args.view });
  }

  async publishHome(args: { userId: string; view: HomeView }): Promise<void> {
    // slack-edge の型は App Home のグラフと表（table）を認めていないので、送る直前のここだけで型を合わせる
    await this.client.views.publish({ user_id: args.userId, view: args.view as HomeTabView });
  }

  async getUserName(userId: string): Promise<string> {
    const { user } = await this.client.users.info({ user: userId });
    // 表示名が未設定だと空文字が返るので、?? ではなく || で空文字も飛ばす
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
    return user?.profile?.display_name || user?.profile?.real_name || user?.real_name || userId;
  }
}
