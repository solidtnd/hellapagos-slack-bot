import { bindings, defineConfig, triggers } from "cf/config";

/** Slack のワークスペースの ID。ワークスペースは1つなので、開発用と本番用で同じ。 */
const TEAM_ID = "T05JQG6HM5K";

/**
 * 環境ごとに違う値。
 * --mode production のときだけ本番になり、それ以外（ローカルの開発、テスト、--mode なしのデプロイ）は開発用になる。
 * Slack が米国東部から Worker を呼ぶので、D1 も往復が短くなるように米国東部（作成時に enam を指定）に置いている。
 */
const ENVIRONMENTS = {
  development: {
    name: "hellapagos-dev",
    database: { name: "hellapagos-dev", id: "41392ac1-c4ff-4006-86bd-2bd3c3c07a0c" },
    channelId: "C0CU8T8EVEJ",
    appId: "A0CUAR4BN82",
  },
  production: {
    name: "hellapagos",
    database: { name: "hellapagos", id: "c7cc906e-486d-42ba-8934-79824818f2f8" },
    channelId: "C0CTVEVHWMV",
    appId: "A0CUCTAQUDP",
  },
};

export default defineConfig(({ mode }) => {
  const production = mode === "production";
  const env = production ? ENVIRONMENTS.production : ENVIRONMENTS.development;
  return {
    worker: {
      name: env.name,
      entrypoint: "src/index.ts",
      compatibilityDate: "2026-12-01",
      // ダッシュボードで、あとからログを見られるようにする。
      observability: { enabled: true },
      // 過去のバージョンを直接開ける URL を閉じる。開けたままだと、穴を直しても古いコードを外から呼べてしまうため。
      previewUrls: false,
      env: {
        DB: bindings.d1(env.database),
        CHANNEL_ID: bindings.text(env.channelId),
        // App Home を開くリンクに使う
        TEAM_ID: bindings.text(TEAM_ID),
        APP_ID: bindings.text(env.appId),
      },
      // 本番は、ゲームを始めるときに "0 0 * * MON-FRI" と "0 8 * * MON-FRI"（日本時間の 9:00 / 17:00）を足す。
      // 開発用は、日本時間の平日 9:00〜18:00 に毎時起動し、仮の時刻を次の定時へ進めてその定時の処理を動かす。
      // dev チャンネルで試さないときは、開発用の triggers を空にしてデプロイし直す（毎時投稿されて邪魔になるため）。
      triggers: production ? [] : [triggers.scheduled({ schedule: "0 0-9 * * MON-FRI" })],
    },
  };
});
