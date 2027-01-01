import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import path from "node:path";
import { defineConfig } from "vitest/config";

const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));

export default defineConfig({
  test: {
    projects: [
      {
        // 純粋関数: ゲームロジック、日付、Block Kit の組み立て。
        resolve: {
          // Windows で小文字のドライブ文字（g:）から実行すると、vitest が別のパスとして二重に読み込まれて動かないので、1つに決める。
          alias: { vitest: path.join(process.cwd(), "node_modules/vitest/dist/index.js") },
          // import の @/、@test/、@root/ を tsconfig の paths から解決する。
          tsconfigPaths: true,
        },
        test: {
          name: "node",
          include: ["test/node/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        // D1、定時処理、ハンドラー、エントリ: workerd とローカルの D1 で動かす。
        resolve: { tsconfigPaths: true },
        plugins: [
          cloudflareTest({
            remoteBindings: false,
            config: true,
            miniflare: {
              bindings: { TEST_MIGRATIONS: migrations, SLACK_BOT_TOKEN: "xoxb-test", SLACK_SIGNING_SECRET: "test-signing-secret" },
              // モック画面のファイルは `with { type: "text" }` で文字列として読み込む。
              // ビルド（esbuild）はこの指定を解釈するが、テスト（Vite）は無視するので、ここでも文字列として扱わせる。
              modulesRules: [{ type: "Text", include: ["**/*.html", "**/*.css", "**/*.client.js"] }],
            },
          }),
        ],
        test: {
          name: "workers",
          include: ["test/workers/**/*.test.ts"],
          setupFiles: ["./test/workers/apply-migrations.ts"],
        },
      },
    ],
  },
});
