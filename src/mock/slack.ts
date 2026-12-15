import type { Message, ModalView, SlackPort } from "../slack/port";
import { mockUserName } from "./users";

/** モックの trigger_id。誰がモーダルを開いたかを中に持たせる。 */
export function mockTriggerId(userId: string): string {
  return `mock:${userId}:${crypto.randomUUID()}`;
}

function userOfTrigger(triggerId: string): string {
  const [prefix, userId] = triggerId.split(":");
  if (prefix !== "mock" || !userId) throw new Error(`モックの trigger_id ではない: ${triggerId}`);
  return userId;
}

/** SlackPort を、D1 のモック用テーブルで実装する。 */
export class MockSlack implements SlackPort {
  constructor(
    private readonly db: D1Database,
    private readonly nowIso: () => string,
  ) {}

  async postMessage(args: { channel: string; threadTs?: string } & Message): Promise<{ ts: string }> {
    const ts = `${Date.now()}.${crypto.randomUUID().slice(0, 8)}`;
    await this.db
      .prepare("INSERT INTO mock_posts (ts, channel, thread_ts, text, blocks) VALUES (?, ?, ?, ?, ?)")
      .bind(ts, args.channel, args.threadTs ?? null, args.text, args.blocks ? JSON.stringify(args.blocks) : null)
      .run();
    return { ts };
  }

  async update(args: { channel: string; ts: string } & Message): Promise<void> {
    await this.db
      .prepare("UPDATE mock_posts SET text = ?, blocks = ?, edited = 1 WHERE ts = ?")
      .bind(args.text, args.blocks ? JSON.stringify(args.blocks) : null, args.ts)
      .run();
  }

  async postEphemeral(args: { channel: string; user: string } & Message): Promise<void> {
    await this.db
      .prepare("INSERT INTO mock_ephemerals (user_id, text, at) VALUES (?, ?, ?)")
      .bind(args.user, args.text, this.nowIso())
      .run();
  }

  async openModal(args: { triggerId: string; view: ModalView }): Promise<void> {
    await this.db
      .prepare("INSERT INTO mock_modals (user_id, view) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET view = excluded.view")
      .bind(userOfTrigger(args.triggerId), JSON.stringify(args.view))
      .run();
  }

  async getUserName(userId: string): Promise<string> {
    return mockUserName(userId);
  }

  /** モーダルを閉じる（送信後、またはキャンセル）。 */
  async closeModal(userId: string): Promise<void> {
    await this.db.prepare("DELETE FROM mock_modals WHERE user_id = ?").bind(userId).run();
  }
}
