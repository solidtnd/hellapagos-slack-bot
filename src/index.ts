import { fixedClock } from "./calendar";
import { createDeps, type Deps } from "./deps";
import type { AppEnv } from "./env";
import { runEvening } from "./jobs/evening";
import { runMorning } from "./jobs/morning";
import type { JobReport } from "./jobs/run";
import { handleMock } from "./mock/routes";
import { MockSlack } from "./mock/slack";
import { ensureMockTables } from "./mock/store";
import type { SlackPort } from "./slack/port";
import { handleSlackRequest } from "./slack/app";
import { WebApiSlack } from "./slack/web-api";

/** cron の文字列で、朝の処理か夕方の処理かを選ぶ（cloudflare.config.ts の triggers と合わせる）。 */
const JOBS: Record<string, (deps: Deps) => Promise<JobReport>> = {
  "0 0 * * 1-5": runMorning, // 日本時間 9:00
  "0 8 * * 1-5": runEvening, // 日本時間 17:00
};

function isMockEnabled(env: AppEnv): boolean {
  return env.MOCK === "1";
}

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
    const job = JOBS[controller.cron];
    if (!job) throw new Error(`知らない cron: ${controller.cron}`);
    // 時計は cron の予定時刻から作る。実行が遅れても、予定していた日の処理として扱うため
    const clock = fixedClock(new Date(controller.scheduledTime));
    let slack: SlackPort;
    if (isMockEnabled(env)) {
      await ensureMockTables(env.DB);
      slack = new MockSlack(env.DB, () => clock.now().toISOString());
    } else {
      slack = new WebApiSlack(env.SLACK_BOT_TOKEN);
    }
    await job(createDeps(env, clock, slack));
  },
} satisfies ExportedHandler<AppEnv>;
