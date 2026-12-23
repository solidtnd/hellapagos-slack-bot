import { type Clock, jstDateTime } from "@/calendar";
import { Repository } from "@/db/repository";
import { StatsRepository } from "@/db/stats";
import { advanceAndRun } from "@/jobs/advance";
import { ensureClockTable, readMockNow, writeMockNow } from "@/mock/clock";
import { resetDb } from "@test/workers/helpers/db";
import { RecordingSlack, type TestDeps, zeroRng } from "@test/workers/helpers/slack";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(resetDb);

/** 進めた先の時計で deps を作り、作った deps を順に残す。 */
const recorder = () => {
  const made: TestDeps[] = [];
  const makeDeps = (clock: Clock): TestDeps => {
    const slack = new RecordingSlack();
    slack.now = clock.now();
    const deps = {
      repo: new Repository(env.DB),
      stats: new StatsRepository(env.DB),
      slack,
      clock,
      rng: zeroRng,
      channelId: "C1",
      homeUrl: "slack://app",
    };
    made.push(deps);
    return deps;
  };
  return { made, makeDeps };
};

describe("仮の時刻を次の定時へ進めて実行する", () => {
  it("仮の時刻がなく、今日の 9:00 に起動したら、今日の 9:00 の朝の処理でゲームを始める", async () => {
    const { made, makeDeps } = recorder();
    const report = await advanceAndRun(env.DB, jstDateTime("2026-12-14", 9), makeDeps);
    expect(report.job).toBe("morning");
    expect(made[0]?.clock.now()).toEqual(jstDateTime("2026-12-14", 9));
    expect(await readMockNow(env.DB, new Date())).toEqual(jstDateTime("2026-12-14", 9));
    expect((await made[0]!.repo.getActiveGame())?.startedOn).toBe("2026-12-14");
  });

  it("起動するたびに定時を1つずつ進め、休業日を飛ばす", async () => {
    const { made, makeDeps } = recorder();
    // 2026-12-18（金）の 9:00 から。毎時起動しても、進むのは定時1つずつ
    for (const hour of [9, 10, 11]) await advanceAndRun(env.DB, jstDateTime("2026-12-18", hour), makeDeps);
    expect(made.map((d) => d.clock.now())).toEqual([
      jstDateTime("2026-12-18", 9),
      jstDateTime("2026-12-18", 17),
      jstDateTime("2026-12-21", 9),
    ]);
  });

  it("仮の時刻が実際の時刻より遅れていたら、予定時刻以後の定時まで追いつく", async () => {
    await ensureClockTable(env.DB);
    await writeMockNow(env.DB, jstDateTime("2026-12-14", 17));
    const { made, makeDeps } = recorder();
    const report = await advanceAndRun(env.DB, jstDateTime("2026-12-16", 10), makeDeps);
    expect(report.job).toBe("evening");
    expect(made[0]?.clock.now()).toEqual(jstDateTime("2026-12-16", 17));
  });
});
