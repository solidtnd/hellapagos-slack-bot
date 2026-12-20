declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    SLACK_BOT_TOKEN: string;
    SLACK_SIGNING_SECRET: string;
  }
}
