import { gameResultMessage, gameResultView } from "@/slack/posts/game-result";
import { textOf } from "@test/node/helpers/message";
import { action, game, player, records } from "@test/node/helpers/records";
import { describe, expect, it } from "vitest";

const HOME_URL = "slack://app?team=T1&id=A1&tab=home";

describe("ゲームの結果", () => {
  it.each(["escaped", "all_dead", "hurricane_lost", "no_players"] as const)("%s", (outcome) => {
    const r = records({
      game: game({ status: "finished", outcome, currentDay: 9 }),
      players:
        outcome === "no_players"
          ? []
          : [
              player("U1", "A", {
                status: outcome === "escaped" ? "escaped" : "eliminated",
                eliminatedDay: outcome === "escaped" ? null : 9,
              }),
              player("U2", "B", { status: "eliminated", eliminatedDay: 4 }),
            ],
      actions: [action("U1", 1, { kind: "wood", foodDelta: 0, woodDelta: 7 })],
    });
    expect(textOf(gameResultMessage(gameResultView(r), HOME_URL))).toMatchSnapshot();
  });
});
