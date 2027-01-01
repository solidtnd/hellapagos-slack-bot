import type { HomeView, Message, ModalView, SlackPort } from "@/slack/port";

type Post = { ts: string; channel: string; threadTs?: string } & Message;

/** 呼び出しを記録する SlackPort（テスト用）。fail が true を返す投稿は例外にする。 */
export class RecordingSlack implements SlackPort {
  posts: Post[] = [];
  updates: ({ channel: string; ts: string } & Message)[] = [];
  ephemerals: ({ channel: string; user: string } & Message)[] = [];
  modals: { triggerId: string; view: ModalView }[] = [];
  homes: { userId: string; view: HomeView }[] = [];
  names = new Map<string, string>();
  fail: (message: Message & { threadTs?: string }) => boolean = () => false;
  /** 投稿した時刻。makeDeps と depsAt が、その deps の時計に合わせる */
  now = new Date(0);
  private seq = 0;

  postMessage(args: { channel: string; threadTs?: string } & Message): Promise<{ ts: string }> {
    if (this.fail(args)) return Promise.reject(new Error("投稿に失敗（テスト）"));
    // 本物の Slack と同じく、整数部を投稿した時刻（UNIX 秒）にする
    const ts = `${Math.floor(this.now.getTime() / 1000)}.${String(++this.seq).padStart(6, "0")}`;
    this.posts.push({ ts, ...args });
    return Promise.resolve({ ts });
  }

  update(args: { channel: string; ts: string } & Message): Promise<void> {
    this.updates.push(args);
    return Promise.resolve();
  }

  postEphemeral(args: { channel: string; user: string } & Message): Promise<void> {
    this.ephemerals.push(args);
    return Promise.resolve();
  }

  openModal(args: { triggerId: string; view: ModalView }): Promise<void> {
    this.modals.push(args);
    return Promise.resolve();
  }

  publishHome(args: { userId: string; view: HomeView }): Promise<void> {
    this.homes.push(args);
    return Promise.resolve();
  }

  getUserName(userId: string): Promise<string> {
    return Promise.resolve(this.names.get(userId) ?? `name-${userId}`);
  }

  /** その人に送った、最後の「本人だけに見えるメッセージ」のテキスト。 */
  lastEphemeral(user: string): string | undefined {
    return this.ephemerals.filter((e) => e.user === user).at(-1)?.text;
  }

  /** チャンネルへの投稿（スレッドを除く）のテキスト。 */
  channelTexts(): string[] {
    return this.posts.filter((p) => !p.threadTs).map((p) => p.text);
  }
}
