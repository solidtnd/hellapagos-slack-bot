import { type Clock, fixedClock } from "./calendar";
import { CRON } from "./cron";
import { createDeps, type Deps } from "./deps";
import type { AppEnv } from "./env";
import { runEvening } from "./jobs/evening";
import { runMorning } from "./jobs/morning";
import { advanceAndRun } from "./jobs/virtual-clock";
import { createMockDeps } from "./mock/deps";
import { handleMock } from "./mock/routes";
import { ensureMockTables } from "./mock/store";
import { handleSlackRequest } from "./slack/app";
import { WebApiSlack } from "./slack/web-api";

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
    const makeDeps = (clock: Clock): Deps =>
      isMockEnabled(env) ? createMockDeps(env, clock) : createDeps(env, clock, new WebApiSlack(env.SLACK_BOT_TOKEN));
    // 時計は cron の予定時刻から作る。実行が遅れても、予定していた日の処理として扱うため
    const scheduled = new Date(controller.scheduledTime);
    switch (controller.cron) {
      case CRON.morning:
        await runMorning(makeDeps(fixedClock(scheduled)));
        return;
      case CRON.evening:
        await runEvening(makeDeps(fixedClock(scheduled)));
        return;
      case CRON.virtualClock:
        await advanceAndRun(env.DB, scheduled, makeDeps);
        return;
      default:
        throw new Error(`知らない cron: ${controller.cron}`);
    }
  },
} satisfies ExportedHandler<AppEnv>;
