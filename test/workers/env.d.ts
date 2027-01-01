import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[];
      SLACK_BOT_TOKEN: string;
      SLACK_SIGNING_SECRET: string;
    }
  }
}
