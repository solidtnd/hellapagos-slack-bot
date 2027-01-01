import { waterText, woodText } from "@/slack/posts/thread";
import { describe, expect, it } from "vitest";

describe("スレッドの書き込み", () => {
  it("嵐の日に咬まれたときは「次の営業日の夕方まで動けない」を出さない", () => {
    expect(woodText("A", 2, 1, true, true)).toContain("次の営業日の夕方まで動けない");
    expect(woodText("A", 2, 1, true, false)).not.toContain("次の営業日の夕方まで動けない");
  });

  it("快晴で水が得られなかったときも、誰が水汲みに行ったかを書く", () => {
    expect(waterText("A", 0)).toBe("🪣 Aさんが水汲みに行った… 快晴で水は得られなかった");
  });

  it("伐採の追加0本は木材だけを書き、追加に成功したら挑戦した本数も書く", () => {
    expect(woodText("A", 0, 1, false, true)).toBe("🪓 Aさんが伐採で 🪵+1");
    expect(woodText("A", 3, 4, false, true)).toBe("🪓 Aさんが伐採で追加3本に挑戦… 成功！ 🪵+4");
  });
});
