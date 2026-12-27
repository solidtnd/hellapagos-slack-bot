import { bindings, defineConfig, triggers } from "cf/config";
import { CRON } from "./src/cron.ts";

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
      // 本番は、デプロイした後の最初の営業日の 9:00 に、ゲームが始まる。
      // 開発用は、#hellapagos-dev で試さないときは空にしてデプロイし直す（毎時投稿されて邪魔になるため）。
      triggers: (production ? [CRON.morning, CRON.evening] : [CRON.virtualClock]).map((schedule) => triggers.scheduled({ schedule })),
    },
  };
});
