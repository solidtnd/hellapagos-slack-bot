import type { Clock } from "@/calendar";
import { createDeps, type Deps } from "@/deps";
import type { AppEnv } from "@/env";
import { MockSlack } from "./slack";

export type MockDeps = Deps & { slack: MockSlack };

/** モックの deps。Slack の代わりに、D1 のモック用テーブルへ投稿する。 */
export const createMockDeps = (env: AppEnv, clock: Clock): MockDeps => {
  return createDeps(env, clock, new MockSlack(env.DB, clock));
};
