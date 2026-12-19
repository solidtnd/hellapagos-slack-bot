/**
 * Slack を呼ぶ部分のインターフェース。ハンドラーと定時処理はこれだけを使う。
 * 本番は Slack API、テストは呼び出しを記録する実装、モックは D1 のモック用テーブルで実装する。
 */

// ---- Block Kit（使う部分だけ。Slack のライブラリには依存しない） ----

export type TextObject = { type: "mrkdwn" | "plain_text"; text: string; emoji?: boolean };

export type ButtonElement = {
  type: "button";
  action_id: string;
  text: TextObject;
  value?: string;
  style?: "primary" | "danger";
};

export type OptionObject = { text: TextObject; value: string; description?: TextObject };

export type RadioButtonsElement = {
  type: "radio_buttons";
  action_id: string;
  options: OptionObject[];
  initial_option?: OptionObject;
};

export type StaticSelectElement = {
  type: "static_select";
  action_id: string;
  placeholder?: TextObject;
  options: OptionObject[];
  initial_option?: OptionObject;
};

export type Block =
  | { type: "header"; text: TextObject; block_id?: string }
  | { type: "section"; text?: TextObject; fields?: TextObject[]; block_id?: string }
  | { type: "context"; elements: TextObject[]; block_id?: string }
  | { type: "divider"; block_id?: string }
  | { type: "actions"; elements: ButtonElement[]; block_id?: string }
  | { type: "input"; block_id: string; label: TextObject; element: RadioButtonsElement | StaticSelectElement };

export type ModalView = {
  type: "modal";
  callback_id: string;
  private_metadata: string;
  title: TextObject;
  submit?: TextObject;
  close?: TextObject;
  blocks: Block[];
};

/** 投稿の本文。text は通知とブロックを表示できない環境のための代わりの文。 */
export type Message = { text: string; blocks?: Block[] };

export interface SlackPort {
  /** チャンネルに投稿する。threadTs を渡すとスレッドに書き込む。投稿の ts を返す。 */
  postMessage(args: { channel: string; threadTs?: string } & Message): Promise<{ ts: string }>;
  /** 投稿を書き換える（chat.update）。 */
  update(args: { channel: string; ts: string } & Message): Promise<void>;
  /** 本人だけに見えるメッセージ（chat.postEphemeral）。 */
  postEphemeral(args: { channel: string; user: string } & Message): Promise<void>;
  /** モーダルを開く（views.open）。 */
  openModal(args: { triggerId: string; view: ModalView }): Promise<void>;
  /** 表示名を取得する（users.info）。優先順は表示名 → 氏名。 */
  getUserName(userId: string): Promise<string>;
}
