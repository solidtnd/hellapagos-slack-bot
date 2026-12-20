import { bindings, defineConfig } from "cf/config";

/**
 * 環境ごとに違う値。
 * --mode production のときだけ本番になり、それ以外（ローカルの開発、テスト、--mode なしのデプロイ）は開発用になる。
 */
const ENVIRONMENTS = {
  development: {
    name: "hellapagos-dev",
    database: { name: "hellapagos-dev", id: "284b4e95-a08b-4738-b118-8cab5f4b55e4" },
    channelId: "C0CU8T8EVEJ",
  },
  production: {
    name: "hellapagos",
    database: { name: "hellapagos", id: "2695333a-8493-4352-a0e6-9c68fe8a1df7" },
    channelId: "C0CTVEVHWMV",
  },
};

export default defineConfig(({ mode }) => {
  const env = mode === "production" ? ENVIRONMENTS.production : ENVIRONMENTS.development;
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
      },
      // Slack との接続ができるまでは、どちらの環境でも定時処理を動かさない。投稿しようとしてエラーになるため。
      // 接続できたら、本番だけ triggers.scheduled で "0 0 * * 1-5" と "0 8 * * 1-5"（日本時間の 9:00 / 17:00）を足す。
    },
  };
});
