import { systemClock } from "@/calendar";
import { createDeps } from "@/deps";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { RecordingSlack } from "./helpers/slack";

it("App Home のリンクは、設定したワークスペースとアプリの、ホームのタブを指す", () => {
  const url = new URL(createDeps(env, systemClock, new RecordingSlack()).homeUrl);
  expect(url.protocol).toBe("slack:");
  expect(Object.fromEntries(url.searchParams)).toEqual({ team: env.TEAM_ID, id: env.APP_ID, tab: "home" });
});
