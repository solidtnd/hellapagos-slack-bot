# hellapagos-slack-bot

無人島サバイバルゲーム「ヘルパゴス」を、Slack のチャンネルで毎営業日1日ずつ遊ぶための bot です。Cloudflare Workers と D1 で動かします。

Slack のボタンとモーダル、App Home（終わったゲームの記録）を開いたイベントは `/slack/events` で受け取り、定時処理は Cron Triggers で動かします。ローカルでは、Slack につながずにモック画面でゲームを通しで遊べます。

## 準備

Node.js の v24 以上（v26 で動作確認）が必要です。Cloudflare のアカウントやログインは要りません。

```sh
npm install
cp .dev.vars.example .dev.vars   # MOCK=1。モック画面を有効にする
```

## モックで遊ぶ

```sh
npm run dev
```

ローカルの D1 にマイグレーションを当ててから、`cf dev` が起動します。ブラウザで http://localhost:8787/mock を開いてください。

上のヘッダーで時刻を進めます。左が Slack のチャンネルの代わり、右がテスト用の操作です。

| 場所       | 操作             | 内容                                                                                                                   |
| ---------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| ヘッダー   | 次の定時へ進む   | 次の営業日の 9:00 か 17:00 まで時刻を進め、その時刻の定時処理（朝の処理か夕方の処理）を実行する                        |
| ヘッダー   | 同じ時刻で再実行 | 今の時刻の定時処理をもう一度実行する。二重実行で状態が壊れないことを確かめる                                           |
| ヘッダー   | 日時を指定       | 指定した日付の 9:00 か 17:00 へ進む（先へだけ進める）。休業日を指定すると、定時処理は何もしない                        |
| チャンネル | App Home を開く  | 選んだユーザーの App Home（終わったゲームの記録）を、チャンネルの場所に出す。もう一度押すと戻る                        |
| チャンネル | 操作するユーザー | ボタンを押す人を切り替える。固定のユーザーは5人                                                                        |
| 右         | ダミーの参加者   | ダミーをまとめて参加させる、参加済みの全員にアクションさせる、投票させる。アクションの種類と伐採の本数、投票先を選べる |
| 右         | ゲームの状態     | 天気の並び、在庫、参加者の状態など、本番では見えない情報                                                               |
| 右         | データを初期化   | ゲームとモックのデータをすべて消す                                                                                     |

遊び方の例:

1. 開いた直後の時刻は、今日の 8:00 です。「次の定時へ進む」で 9:00 にすると、第1ゲームの1日目の朝の投稿が出ます。
2. ユーザーを切り替えながら、朝の投稿の 🎣 釣り / 🪣 水汲み / 🪓 伐採 を押します。初めて押した人は、参加者として登録されます。結果はスレッドに書き込まれます。
3. 「次の定時へ進む」で 17:00 にすると、夕方の判定（代行、消費、投票の募集など）が行われます。
4. 投票がある日は、夕方の投稿の 🗳 投票する から投票し、翌朝 9:00 に集計されます。
5. 脱出、全滅、嵐での全員敗北のどれかでゲームが終わると、次の営業日の 9:00 から次のゲームが始まります。

モックは `MOCK=1` のときだけ有効です。設定しないと `/mock` は 404 になります。

## Slack で動かす

Slack アプリは開発用（ヘルパゴス (dev)）と本番用（ヘルパゴス）の2つで、それぞれ別の Worker につながります。

|        | Worker                                   | チャンネル        |
| ------ | ---------------------------------------- | ----------------- |
| 開発用 | `hellapagos-dev`（`npm run deploy:dev`） | `#hellapagos-dev` |
| 本番   | `hellapagos`（`npm run deploy:prod`）    | `#hellapagos`     |

各 Worker に、対応するアプリの Bot Token と Signing Secret を登録します（値はコードや設定ファイルには書きません）。

```sh
npx cf workers secrets update SLACK_BOT_TOKEN --worker hellapagos-dev --type secret_text
npx cf workers secrets update SLACK_SIGNING_SECRET --worker hellapagos-dev --type secret_text
# 本番は --worker hellapagos で、本番用のアプリの値を登録する
```

App Home を表示するには、アプリの設定で App Home のホームタブを有効にし、Event Subscriptions の Request URL（Worker の URL + `/slack/events`）と、bot のイベント `app_home_opened` を登録します。

bot はチャンネルに招待しないと投稿できません（`/invite @hellapagos-dev`、`/invite @hellapagos`）。

### 開発用の cron

開発用の Worker は、日本時間の平日 9:00〜18:00 に毎時起動し、仮の時刻を次の定時（9:00 か 17:00）へ1つ進めて、その定時処理を `#hellapagos-dev` に投稿します。1時間ごとに半日進むので、何日も待たずに1ゲームを通して試せます。

試さないときは、`cloudflare.config.ts` の開発用の `triggers` を空にして `npm run deploy:dev` し直してください。

### 本番の cron

本番の Worker は、営業日の 9:00 と 17:00 に定時処理を行います。`npm run deploy:prod` した後の最初の営業日の 9:00 に1日目が始まるので、secret の登録、bot の招待、チャンネルの公開は、それまでに済ませてください。

## テスト

```sh
npm run check       # 型の確認、ESLint、書式の確認、テストをまとめて実行する
npm test            # Node のテストと、workerd とローカルの D1 を使うテスト
npm run typecheck   # cf workers types で型を作ってから tsc --noEmit
npm run lint        # ESLint（typescript-eslint の推奨と、アロー関数、@/ の import などの取り決め）
npm run format      # Prettier で整形する（import の並べ替えと、使っていない import の削除も含む）
```
