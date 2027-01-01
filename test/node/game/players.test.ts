import { GAME_DAYS } from "@/game/constants";
import { eligibleVoters, isSickOn, survivorsOnDay, type PlayerFacts } from "@/game/players";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { gameDay, players } from "./arbitraries";

/** すでに参加していて、前の日までに脱落していない人か。 */
const isSurvivorOn = (p: PlayerFacts, day: number) => p.joinedDay <= day && !(p.status === "eliminated" && p.eliminatedDay! < day);

describe("その日の生存者", () => {
  it("参加済みで前の日までに脱落していない人を、元の順番のまま選ぶ", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        expect(survivorsOnDay(ps, day)).toEqual(ps.filter((p) => isSurvivorOn(p, day)));
      }),
    );
  });

  it("その日に脱落した人と脱出した人も、その日の生存者に含める", async () => {
    await fc.assert(
      fc.property(players, (ps) => {
        for (const p of ps.filter((p) => p.status === "eliminated")) {
          expect(survivorsOnDay(ps, p.eliminatedDay!)).toContain(p);
        }
        for (const p of ps.filter((p) => p.status === "escaped")) {
          expect(survivorsOnDay(ps, GAME_DAYS)).toContain(p);
        }
      }),
    );
  });
});

describe("病気", () => {
  it("前の日に咬まれた人だけが、その日はアクションできない", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        for (const p of ps) expect(isSickOn(p, day)).toBe(p.bittenDays.includes(day - 1));
      }),
    );
  });

  it("後の日に咬まれても、それより前の日の病気と投票できる人は変わらない", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        const later = ps.map((p) => ({ ...p, bittenDays: [...p.bittenDays, day + 1] }));
        expect(later.map((p) => isSickOn(p, day))).toEqual(ps.map((p) => isSickOn(p, day)));
        expect(eligibleVoters(later, day).map((p) => p.userId)).toEqual(eligibleVoters(ps, day).map((p) => p.userId));
      }),
    );
  });
});

describe("投票できる人", () => {
  it("その日の生存者のうち、その日に咬まれていない人", async () => {
    await fc.assert(
      fc.property(players, gameDay, (ps, day) => {
        expect(eligibleVoters(ps, day)).toEqual(survivorsOnDay(ps, day).filter((p) => !p.bittenDays.includes(day)));
      }),
    );
  });
});
