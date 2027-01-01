/**
 * Slack を呼ぶ部分のインターフェース。ハンドラーと定時処理はこれだけを使う。
 * 本番は Slack API、テストは呼び出しを記録する実装、モックは D1 のモック用テーブルで実装する。
 */

import type { AnyHomeTabBlock, AnyMessageBlock, DataVisualizationBlock, ModalView as SlackModalView, TableBlock } from "slack-edge";

// Block Kit は型だけを slack-edge から借りる。Slack の仕様どおりに組めているかを型で確かめるため
export type { AnyMessageBlock as Block, Button as ButtonElement, PlainTextOption as OptionObject } from "slack-edge";

/** モーダル。ハンドラーが送信を受け取るので、callback_id と private_metadata を必ず持たせる。 */
export type ModalView = SlackModalView & { callback_id: string; private_metadata: string };

/** App Home に置けるブロック。Slack ではグラフと表（table）も置けるが、slack-edge の型には入っていないので足す。 */
export type HomeBlock = AnyHomeTabBlock | DataVisualizationBlock | TableBlock;

/** App Home の表示。 */
export interface HomeView {
  type: "home";
  blocks: HomeBlock[];
}

/** 投稿の本文。text は通知とブロックを表示できない環境のための代わりの文。 */
export interface Message {
  text: string;
  blocks?: AnyMessageBlock[];
}

export interface SlackPort {
  /** チャンネルに投稿する。threadTs を渡すとスレッドに書き込む。投稿の ts を返す。 */
  postMessage(args: { channel: string; threadTs?: string } & Message): Promise<{ ts: string }>;
  /** 投稿を書き換える（chat.update）。投稿が消されていれば、何もしない。 */
  update(args: { channel: string; ts: string } & Message): Promise<void>;
  /** 本人だけに見えるメッセージ（chat.postEphemeral）。 */
  postEphemeral(args: { channel: string; user: string } & Message): Promise<void>;
  /** モーダルを開く（views.open）。 */
  openModal(args: { triggerId: string; view: ModalView }): Promise<void>;
  /** 指定した人の App Home を置き換える（views.publish）。 */
  publishHome(args: { userId: string; view: HomeView }): Promise<void>;
  /** 表示名を取得する（users.info）。優先順は 表示名 → 氏名 → ユーザー ID。 */
  getUserName(userId: string): Promise<string>;
}
