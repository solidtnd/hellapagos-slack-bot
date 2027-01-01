/** ゲームの記録の型と、D1 の行からの変換。スキーマ（migrations/）を変えたら、ここも変える。 */

import type { ActionOutcome } from "@/game/actions";
import type { ActionKind, WoodExtra } from "@/game/constants";
import type { PlayerFacts, PlayerStatus } from "@/game/players";
import type { Consumption } from "@/game/stock";
import type { GameOutcome, VoteKind } from "@/game/survival";
import type { Vote } from "@/game/vote";
import type { Weather } from "@/game/weather";

type GameStatus = "active" | "finished";
export type Phase = "action" | "closing" | "vote" | "tallying" | "closed";
export type JobStep = "evening" | "tally" | "advance";

export interface Game {
  id: number;
  status: GameStatus;
  weather: Weather[];
  currentDay: number;
  outcome: GameOutcome | null;
  startedOn: string;
  endedOn: string | null;
  resultTs: string | null;
}

export interface Day {
  gameId: number;
  day: number;
  date: string;
  phase: Phase;
  voteKind: VoteKind | null;
  eliminateCount: number | null;
  morningTs: string | null;
  eveningTs: string | null;
  voteResultTs: string | null;
}

export interface Player extends PlayerFacts {
  gameId: number;
  displayName: string;
}

export interface ActionRecord extends ActionOutcome {
  gameId: number;
  day: number;
  userId: string;
  kind: ActionKind;
  isAuto: boolean;
}

/** ゲームの判定に使う記録の一式。 */
export interface GameRecords {
  game: Game;
  players: Player[];
  actions: ActionRecord[];
  consumptions: Consumption[];
}

/** 新しく書き込むアクション。 */
export type NewAction = Omit<ActionRecord, "gameId" | "day"> & { createdAt: string };

/** D1 から読んだ1行。 */
export type Row = Record<string, unknown>;

/** 参加者を読む SELECT。咬まれた日の一覧を、アクションの記録から JSON の配列で添える。 */
export const SELECT_PLAYERS = `SELECT p.*,
  (SELECT json_group_array(a.day) FROM actions a WHERE a.game_id = p.game_id AND a.user_id = p.user_id AND a.bitten = 1) AS bitten_days
  FROM players p`;

export const toGame = (r: Row): Game => {
  return {
    id: r.id as number,
    status: r.status as GameStatus,
    weather: JSON.parse(r.weather as string) as Weather[],
    currentDay: r.current_day as number,
    outcome: r.outcome as GameOutcome | null,
    startedOn: r.started_on as string,
    endedOn: r.ended_on as string | null,
    resultTs: r.result_ts as string | null,
  };
};

export const toDay = (r: Row): Day => {
  return {
    gameId: r.game_id as number,
    day: r.day as number,
    date: r.date as string,
    phase: r.phase as Phase,
    voteKind: r.vote_kind as VoteKind | null,
    eliminateCount: r.eliminate_count as number | null,
    morningTs: r.morning_ts as string | null,
    eveningTs: r.evening_ts as string | null,
    voteResultTs: r.vote_result_ts as string | null,
  };
};

export const toPlayer = (r: Row): Player => {
  return {
    gameId: r.game_id as number,
    userId: r.user_id as string,
    displayName: r.display_name as string,
    joinedDay: r.joined_day as number,
    status: r.status as PlayerStatus,
    eliminatedDay: r.eliminated_day as number | null,
    bittenDays: JSON.parse(r.bitten_days as string) as number[],
  };
};

export const toAction = (r: Row): ActionRecord => {
  return {
    gameId: r.game_id as number,
    day: r.day as number,
    userId: r.user_id as string,
    kind: r.kind as ActionKind,
    isAuto: r.is_auto === 1,
    woodExtra: r.wood_extra as WoodExtra | null,
    bitten: r.bitten === 1,
    foodDelta: r.food_delta as number,
    waterDelta: r.water_delta as number,
    woodDelta: r.wood_delta as number,
  };
};

export const toConsumption = (r: Row): Consumption => {
  return { day: r.day as number, survivors: r.survivors as number };
};

export const toVote = (r: Row): Vote => {
  return { voterId: r.voter_id as string, targetId: r.target_id as string };
};
