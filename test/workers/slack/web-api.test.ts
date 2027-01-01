import { WebApiSlack } from "@/slack/web-api";
import { stubSlackApi } from "@test/workers/helpers/slack-api";
import { afterEach, describe, expect, it } from "vitest";

let api: ReturnType<typeof stubSlackApi>;

afterEach(() => api.restore());

const blocks = [{ type: "section" as const, text: { type: "mrkdwn" as const, text: "本文" } }];

describe("WebApiSlack", () => {
  it("postMessage: スレッドに書き込み、Slack が返した ts を返す", async () => {
    api = stubSlackApi({ "chat.postMessage": { ts: "1700000000.123456" } });
    const result = await new WebApiSlack("xoxb-test").postMessage({
      channel: "C1",
      threadTs: "1699999999.000001",
      text: "代わりの文",
      blocks,
    });
    expect(result).toEqual({ ts: "1700000000.123456" });
    const [call] = api.of("chat.postMessage");
    expect(call?.authorization).toBe("Bearer xoxb-test");
    expect(call?.params).toMatchObject({ channel: "C1", thread_ts: "1699999999.000001", text: "代わりの文" });
    expect(JSON.parse(call!.params.blocks!)).toEqual(blocks);
  });

  it("update: ts の投稿を書き換える", async () => {
    api = stubSlackApi();
    await new WebApiSlack("xoxb-test").update({ channel: "C1", ts: "1700000000.000001", text: "新しい文", blocks });
    expect(api.of("chat.update")[0]?.params).toMatchObject({ channel: "C1", ts: "1700000000.000001", text: "新しい文" });
  });

  it("update: 投稿が消されていれば、何もせずに終わる", async () => {
    api = stubSlackApi({ "chat.update": { ok: false, error: "message_not_found" } });
    await new WebApiSlack("xoxb-test").update({ channel: "C1", ts: "1700000000.000001", text: "新しい文" });
    expect(api.of("chat.update")).toHaveLength(1);
  });

  it("update: ほかの理由で失敗したら、例外になる", async () => {
    api = stubSlackApi({ "chat.update": { ok: false, error: "channel_not_found" } });
    await expect(new WebApiSlack("xoxb-test").update({ channel: "C1", ts: "1700000000.000001", text: "x" })).rejects.toThrow(
      "channel_not_found",
    );
  });

  it("postEphemeral: 本人だけに送る", async () => {
    api = stubSlackApi();
    await new WebApiSlack("xoxb-test").postEphemeral({ channel: "C1", user: "U1", text: "断り" });
    expect(api.of("chat.postEphemeral")[0]?.params).toMatchObject({ channel: "C1", user: "U1", text: "断り" });
  });

  it("openModal: trigger_id でモーダルを開く", async () => {
    api = stubSlackApi();
    const view = {
      type: "modal" as const,
      callback_id: "wood_modal",
      private_metadata: "{}",
      title: { type: "plain_text" as const, text: "伐採" },
      blocks: [],
    };
    await new WebApiSlack("xoxb-test").openModal({ triggerId: "trig", view });
    const [call] = api.of("views.open");
    expect(call?.params.trigger_id).toBe("trig");
    expect(JSON.parse(call!.params.view!)).toEqual(view);
  });

  it("publishHome: 指定した人のホームを置き換える", async () => {
    api = stubSlackApi();
    const view = { type: "home" as const, blocks };
    await new WebApiSlack("xoxb-test").publishHome({ userId: "U1", view });
    const [call] = api.of("views.publish");
    expect(call?.params.user_id).toBe("U1");
    expect(JSON.parse(call!.params.view!)).toEqual(view);
  });

  it("getUserName: 表示名があれば表示名", async () => {
    api = stubSlackApi({ "users.info": { user: { real_name: "山田 太郎", profile: { display_name: "taro", real_name: "山田 太郎" } } } });
    expect(await new WebApiSlack("xoxb-test").getUserName("U1")).toBe("taro");
    expect(api.of("users.info")[0]?.params.user).toBe("U1");
  });

  it("getUserName: 表示名が空なら氏名", async () => {
    api = stubSlackApi({ "users.info": { user: { real_name: "山田 太郎", profile: { display_name: "", real_name: "山田 太郎" } } } });
    expect(await new WebApiSlack("xoxb-test").getUserName("U1")).toBe("山田 太郎");
  });

  it("getUserName: 表示名も氏名もなければユーザー ID", async () => {
    api = stubSlackApi({ "users.info": { user: { real_name: "", profile: { display_name: "", real_name: "" } } } });
    expect(await new WebApiSlack("xoxb-test").getUserName("U1")).toBe("U1");
  });

  it("Slack が ok: false を返すと、例外になる", async () => {
    api = stubSlackApi({ "chat.postMessage": { ok: false, error: "not_in_channel" } });
    await expect(new WebApiSlack("xoxb-test").postMessage({ channel: "C1", text: "x" })).rejects.toThrow("not_in_channel");
  });
});
