import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// 既存のプリセットに沿う。プロジェクトで足すのは、プリセットにない書き方の取り決めだけにする。
export default defineConfig(
  // モック画面のブラウザ用スクリプトは TypeScript の型検査の外にあるので、対象にしない。
  { ignores: [".cloudflare/", ".wrangler/", "src/mock/page.client.js"] },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      // 関数は const とアロー関数で書く。
      "func-style": ["error", "expression"],
      // 親フォルダは、src/ は @/、test/ は @test/、リポジトリの直下は @root/ で書く。
      "no-restricted-imports": ["error", { patterns: [{ regex: "^\\.\\./", message: "@/ か @test/ か @root/ で書く。" }] }],
      // 型だけの import には type を付ける（verbatimModuleSyntax と合わせる）。
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
    },
  },
  // 書式は Prettier に任せる。
  prettier,
);
