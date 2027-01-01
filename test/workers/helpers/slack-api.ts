import { vi } from "vitest";

/** Slack Web API への1回の呼び出し。params はフォームの値（blocks や view は JSON の文字列）。 */
export interface ApiCall {
  method: string;
  params: Record<string, string>;
  authorization: string | null;
}

/**
 * fetch を差し替えて、Slack Web API への呼び出しを記録する。
 * 返事は ok: true に、responses の同じメソッドの値を足したもの。chat.postMessage は ts を毎回変える。
 */
export const stubSlackApi = (responses: Record<string, Record<string, unknown>> = {}) => {
  const calls: ApiCall[] = [];
  let seq = 0;
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== "https://slack.com") throw new Error(`Slack 以外への通信: ${request.url}`);
    const method = url.pathname.replace("/api/", "");
    const params = Object.fromEntries(new URLSearchParams(await request.text()));
    calls.push({ method, params, authorization: request.headers.get("authorization") });
    const ts = method === "chat.postMessage" ? { ts: `1700000000.${String(++seq).padStart(6, "0")}` } : {};
    return Response.json({ ok: true, ...ts, ...responses[method] });
  });
  return {
    calls,
    /** そのメソッドの呼び出しだけ。 */
    of: (method: string) => calls.filter((c) => c.method === method),
    restore: () => spy.mockRestore(),
  };
};
