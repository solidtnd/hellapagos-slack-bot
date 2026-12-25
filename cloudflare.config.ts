import { bindings, defineConfig, triggers } from "cf/config";

/** Slack のワークスペースの ID。ワークスペースは1つなので、開発用と本番用で同じ。 */
const TEAM_ID = "T05JQG6HM5K";

/**
 * 環境ごとに違う値。
 * --mode production のときだけ本番になり、それ以外（ローカルの開発、テスト、--mode なしのデプロイ）は開発用になる。
 */
const ENVIRONMENTS = {
  development: {
    name: "hellapagos-dev",
    database: { name: "hellapagos-dev", id: "284b4e95-a08b-4738-b118-8cab5f4b55e4" },
    channelId: "C0CU8T8EVEJ",
    appId: "A0CUAR4BN82",
  },
  production: {
    name: "hellapagos",
    database: { name: "hellapagos", id: "2695333a-8493-4352-a0e6-9c68fe8a1df7" },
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
