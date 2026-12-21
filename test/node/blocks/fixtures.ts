import type { ActionRecord, Day, Game, GameRecords, Player } from "@/db/repository";
import type { Weather } from "@/game/weather";

export const weather = (overrides: Partial<Record<number, Weather>> = {}, hurricaneDay = 9): Weather[] => {
  return Array.from({ length: 12 }, (_, i) => overrides[i + 1] ?? { water: 2, hurricane: i + 1 === hurricaneDay });
};

export const game = (partial: Partial<Game> = {}): Game => {
  return {
    id: 3,
    status: "active",
    weather: weather(),
    currentDay: 1,
    outcome: null,
    startedOn: "2026-12-14",
    endedOn: null,
    resultTs: null,
    ...partial,
  };
};

export const player = (userId: string, name: string, partial: Partial<Player> = {}): Player => {
  return {
    gameId: 3,
    userId,
    displayName: name,
    joinedDay: 1,
    status: "alive",
    eliminatedDay: null,
    bittenDays: [],
    ...partial,
  };
};

export const action = (userId: string, day: number, partial: Partial<ActionRecord> = {}): ActionRecord => {
  return {
    gameId: 3,
    day,
    userId,
    kind: "fish",
    isAuto: false,
    woodExtra: null,
    bitten: false,
    foodDelta: 1,
    waterDelta: 0,
    woodDelta: 0,
    ...partial,
  };
};

export const dayRow = (day: number, partial: Partial<Day> = {}): Day => {
  return {
    gameId: 3,
    day,
    date: "2026-12-14",
    phase: "action",
    voteKind: null,
    eliminateCount: null,
    morningTs: null,
    eveningTs: null,
    voteResultTs: null,
    ...partial,
  };
};

export const records = (partial: Partial<GameRecords> = {}): GameRecords => {
  return { game: game(), players: [], actions: [], consumptions: [], ...partial };
};
