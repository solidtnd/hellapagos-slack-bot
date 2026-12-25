import { type Clock, fixedClock } from "./calendar";
import { createDeps, type Deps } from "./deps";
import type { AppEnv } from "./env";
import { advanceAndRun } from "./jobs/advance";
import { runEvening } from "./jobs/evening";
import { runMorning } from "./jobs/morning";
import type { JobReport } from "./jobs/run";
import { handleMock } from "./mock/routes";
import { MockSlack } from "./mock/slack";
import { ensureMockTables } from "./mock/store";
import { handleSlackRequest } from "./slack/app";
import type { SlackPort } from "./slack/port";
import { WebApiSlack } from "./slack/web-api";

/** cron の文字列で、朝の処理か夕方の処理かを選ぶ（cloudflare.config.ts の triggers と合わせる）。 */
const JOBS: Record<string, (deps: Deps) => Promise<JobReport>> = {
  "0 0 * * MON-FRI": runMorning, // 日本時間 9:00
  "0 8 * * MON-FRI": runEvening, // 日本時間 17:00
};

/** dev の Worker だけに付ける cron。日本時間の平日 9:00〜18:00 に毎時起動し、仮の時刻を次の定時へ進める。 */
const DEV_CRON = "0 0-9 * * MON-FRI";

const isMockEnabled = (env: AppEnv): boolean => {
  return env.MOCK === "1";
};

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/slack/events") {
      return handleSlackRequest(request, env, ctx);
    }
    // モックは MOCK=1 のときだけ。それ以外では経路そのものがない
    if (isMockEnabled(env) && (pathname === "/mock" || pathname.startsWith("/mock/"))) {
      return handleMock(request, env);
    }
    return new Response("Not Found", { status: 404 });
  },

  async scheduled(controller: ScheduledController, env: AppEnv): Promise<void> {
    if (isMockEnabled(env)) await ensureMockTables(env.DB);
    const makeDeps = (clock: Clock): Deps => {
      const slack: SlackPort = isMockEnabled(env)
        ? new MockSlack(env.DB, () => clock.now().toISOString())
        : new WebApiSlack(env.SLACK_BOT_TOKEN);
      return createDeps(env, clock, slack);
    };
    const scheduled = new Date(controller.scheduledTime);
    if (controller.cron === DEV_CRON) {
      await advanceAndRun(env.DB, scheduled, makeDeps);
      return;
    }
    const job = JOBS[controller.cron];
    if (!job) throw new Error(`知らない cron: ${controller.cron}`);
    // 時計は cron の予定時刻から作る。実行が遅れても、予定していた日の処理として扱うため
    await job(makeDeps(fixedClock(scheduled)));
  },
} satisfies ExportedHandler<AppEnv>;
