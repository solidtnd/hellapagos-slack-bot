import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// setup ファイルは複数回動くことがある。applyD1Migrations は当て済みのマイグレーションを飛ばす。
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
