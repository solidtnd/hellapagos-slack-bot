import { type Clock, fixedClock, jstDateTime } from "@/calendar";
import { Repository } from "@/db/repository";
import { StatsRepository } from "@/db/stats";
import type { Deps } from "@/deps";
import type { Rng } from "@/game/random";
import { HOME_URL } from "@test/helpers/home-url";
import { env } from "cloudflare:workers";
import { RecordingSlack } from "./slack";

/** いつも 0 を返す Rng。 */
const zeroRng: Rng = { int: () => 0 };

/** 渡した値を順に返し、使い切った後は 0 を返す Rng。 */
export const rngOf = (values: number[]): Rng => {
  let i = 0;
  return { int: (max) => Math.min(values[i++] ?? 0, max - 1) };
};

export type TestDeps = Deps & { slack: RecordingSlack };

/** その時計で動く、テスト用の deps。 */
export const depsAt = (clock: Clock, rng: Rng = zeroRng, slack = new RecordingSlack()): TestDeps => {
  slack.now = clock.now();
  return {
    repo: new Repository(env.DB),
    stats: new StatsRepository(env.DB),
    slack,
    clock,
    rng,
    channelId: "C1",
    homeUrl: HOME_URL,
  };
};

/** 日本時間の日付と時刻で、テスト用の deps を作る。 */
export const makeDeps = (date: string, hour: number, rng?: Rng, slack?: RecordingSlack): TestDeps => {
  return depsAt(fixedClock(jstDateTime(date, hour)), rng, slack);
};
