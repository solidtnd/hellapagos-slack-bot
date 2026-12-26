import type { GameStats, PersonStats } from "@/game/stats";

export const person = (name: string, partial: Partial<PersonStats> = {}): PersonStats => {
  return {
    name,
    joined: 1,
    escaped: 0,
    votedOut: 0,
    bitten: 0,
    extraTotal: 0,
    bigWins: 0,
    firstActs: 0,
    bestFood: null,
    bestWater: null,
    bestWood: null,
    closestCall: null,
    ...partial,
  };
};

export const gameStats = (id: number, partial: Partial<GameStats> = {}): GameStats => {
  return {
    id,
    outcome: "escaped",
    days: 9,
    startedOn: "2026-12-01",
    endedOn: "2026-12-11",
    players: 0,
    escaped: 0,
    food: 0,
    water: 0,
    wood: 0,
    rafts: 0,
    ...partial,
  };
};
