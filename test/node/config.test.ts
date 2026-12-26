import { describe, expect, it } from "vitest";
// 設定ファイルはリポジトリの直下にあり、@/ と @test/ では書けない
/* eslint-disable no-restricted-imports */
import config from "../../cloudflare.config";
import { scripts } from "../../package.json";
/* eslint-enable no-restricted-imports */

// cf のマイグレーションのコマンドは D1 の ID を引数で受け取るので、package.json と設定の両方に ID がある
describe("マイグレーションを当てる D1", () => {
  it.each([
    ["dev", "development"],
    ["deploy:dev", "development"],
    ["deploy:prod", "production"],
  ] as const)("npm run %s は、設定の %s の D1 に当てる", (script, mode) => {
    const { worker } = config({ mode, isPreview: false });
    expect(/migrations apply (\S+)/.exec(scripts[script])?.[1]).toBe(worker.env.DB.id);
  });
});
