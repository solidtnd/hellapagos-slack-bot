import type { AppEnv } from "@/env";
import worker from "@/index";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";

const hmacHex = async (secret: string, data: string): Promise<string> => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const signedRequest = async (body: string, contentType: string, secret: string): Promise<Request> => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  return new Request("http://localhost/slack/events", {
    method: "POST",
    headers: {
      "content-type": contentType,
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": `v0=${await hmacHex(secret, `v0:${timestamp}:${body}`)}`,
    },
    body,
  });
};

/** Slack が Interactivity で送るのと同じ形の、署名付きリクエスト。secret を変えると、署名が合わないリクエストになる。 */
export const slackRequest = (payload: unknown, secret = env.SLACK_SIGNING_SECRET): Promise<Request> => {
  return signedRequest(`payload=${encodeURIComponent(JSON.stringify(payload))}`, "application/x-www-form-urlencoded", secret);
};

/** Slack が Events API で送るのと同じ形の、署名付きリクエスト。ボタンと違い、JSON で届く。 */
export const eventRequest = (payload: unknown, secret = env.SLACK_SIGNING_SECRET): Promise<Request> => {
  return signedRequest(JSON.stringify(payload), "application/json", secret);
};

/** App Home を開いたイベント。 */
export const homeOpenedPayload = (userId: string, tab: "home" | "messages") => {
  return {
    type: "event_callback",
    token: "t",
    team_id: "T1",
    api_app_id: "A1",
    event_id: "Ev1",
    event_time: 1,
    event: { type: "app_home_opened", user: userId, channel: "D1", tab, event_ts: "1" },
  };
};

/** Worker の fetch に渡し、後から動く処理（waitUntil）が終わるまで待つ。 */
export const send = async (request: Request, e: AppEnv = { ...env, MOCK: undefined }): Promise<Response> => {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, e, ctx);
  await waitOnExecutionContext(ctx);
  return response;
};

/** ボタンの押下（block_actions）。 */
export const buttonPayload = (userId: string, actionId: string, value: string) => {
  return {
    type: "block_actions",
    user: { id: userId, name: userId },
    trigger_id: `trig-${userId}`,
    team: { id: "T1", domain: "test" },
    api_app_id: "A1",
    token: "t",
    container: { type: "message" },
    actions: [{ type: "button", action_id: actionId, block_id: "b", value, text: { type: "plain_text", text: "x" }, action_ts: "1" }],
  };
};

/** モーダルの送信（view_submission）。values は block_id → action_id → 選んだ値。 */
export const submissionPayload = (
  userId: string,
  callbackId: string,
  privateMetadata: string,
  values: Record<string, Record<string, string>>,
) => {
  const state = Object.fromEntries(
    Object.entries(values).map(([block, actions]) => [
      block,
      Object.fromEntries(
        Object.entries(actions).map(([action, value]) => [
          action,
          { type: "static_select", selected_option: { text: { type: "plain_text", text: value }, value } },
        ]),
      ),
    ]),
  );
  return {
    type: "view_submission",
    user: { id: userId, name: userId },
    team: { id: "T1", domain: "test" },
    api_app_id: "A1",
    token: "t",
    trigger_id: "trig",
    view: { id: "V1", type: "modal", callback_id: callbackId, private_metadata: privateMetadata, state: { values: state } },
  };
};
