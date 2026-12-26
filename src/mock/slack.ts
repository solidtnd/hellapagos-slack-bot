import type { Clock } from "@/calendar";
import type { HomeView, Message, ModalView, SlackPort } from "@/slack/port";
import { mockUserName } from "./users";

/** モックの trigger_id。誰がモーダルを開いたかを中に持たせる。 */
export const mockTriggerId = (userId: string): string => {
  return `mock:${userId}:${crypto.randomUUID()}`;
};

const userOfTrigger = (triggerId: string): string => {
  const [prefix, userId] = triggerId.split(":");
  if (prefix !== "mock" || !userId) throw new Error(`モックの trigger_id ではない: ${triggerId}`);
  return userId;
};

/** SlackPort を、D1 のモック用テーブルで実装する。 */
export class MockSlack implements SlackPort {
  constructor(
    private readonly db: D1Database,
    private readonly clock: Clock,
  ) {}

  /** 本人だけのメッセージも同じテーブルに入れ、チャンネルの流れの中に順番どおり並べられるようにする。 */
  private async insert(args: { channel: string; threadTs?: string; userId?: string } & Message): Promise<string> {
    const now = this.clock.now();
    const ts = `${Math.floor(now.getTime() / 1000)}.${crypto.randomUUID().slice(0, 8)}`;
    await this.db
      .prepare("INSERT INTO mock_posts (ts, channel, thread_ts, user_id, text, blocks, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(
        ts,
        args.channel,
        args.threadTs ?? null,
        args.userId ?? null,
        args.text,
        args.blocks ? JSON.stringify(args.blocks) : null,
        now.toISOString(),
      )
      .run();
    return ts;
  }

  async postMessage(args: { channel: string; threadTs?: string } & Message): Promise<{ ts: string }> {
    return { ts: await this.insert(args) };
  }

  async update(args: { channel: string; ts: string } & Message): Promise<void> {
    await this.db
      .prepare("UPDATE mock_posts SET text = ?, blocks = ?, edited = 1 WHERE ts = ?")
      .bind(args.text, args.blocks ? JSON.stringify(args.blocks) : null, args.ts)
      .run();
  }

  async postEphemeral(args: { channel: string; user: string } & Message): Promise<void> {
    await this.insert({ channel: args.channel, userId: args.user, text: args.text, blocks: args.blocks });
  }

  async openModal(args: { triggerId: string; view: ModalView }): Promise<void> {
    await this.db
      .prepare("INSERT INTO mock_modals (user_id, view) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET view = excluded.view")
      .bind(userOfTrigger(args.triggerId), JSON.stringify(args.view))
      .run();
  }

  async publishHome(args: { userId: string; view: HomeView }): Promise<void> {
    await this.db
      .prepare("INSERT INTO mock_homes (user_id, view) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET view = excluded.view")
      .bind(args.userId, JSON.stringify(args.view))
      .run();
  }

  getUserName(userId: string): Promise<string> {
    return Promise.resolve(mockUserName(userId));
  }

  /** モーダルを閉じる（送信後、またはキャンセル）。 */
  async closeModal(userId: string): Promise<void> {
    await this.db.prepare("DELETE FROM mock_modals WHERE user_id = ?").bind(userId).run();
  }
}
