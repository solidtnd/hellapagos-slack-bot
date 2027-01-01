import { bindings, defineConfig, triggers } from "cf/config";
import { CRON } from "./src/cron.ts";

/** Slack のワークスペースの ID。 */
const TEAM_ID = "T05JQG6HM5K";

/**
 * 環境ごとに違う値。
 * --mode production のときだけ本番になり、それ以外（ローカルの開発、テスト、--mode なしのデプロイ）は開発用になる。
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
    channelId: "C0D0HK31960",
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
      observability: { enabled: true },
      previewUrls: false,
      env: {
        DB: bindings.d1(env.database),
        CHANNEL_ID: bindings.text(env.channelId),
        TEAM_ID: bindings.text(TEAM_ID),
        APP_ID: bindings.text(env.appId),
      },
      triggers: (production ? [CRON.morning, CRON.evening] : []).map((schedule) => triggers.scheduled({ schedule })),
    },
  };
});
