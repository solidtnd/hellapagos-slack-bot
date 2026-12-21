import type { ActionKind, WoodExtra } from "@/game/constants";
import type { PlayerStatus } from "@/game/records";
import type { VoteKind } from "@/game/survival";
import type { Weather } from "@/game/weather";

export type GameStatus = "active" | "finished";
export type GameOutcome = "escaped" | "all_dead" | "hurricane_lost" | "no_players";
export type Phase = "action" | "closing" | "vote" | "tallying" | "closed";
export type { PlayerStatus };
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

export interface Player {
  gameId: number;
  userId: string;
  displayName: string;
  joinedDay: number;
  status: PlayerStatus;
  eliminatedDay: number | null;
  bittenDays: number[];
}

export interface ActionRecord {
  gameId: number;
  day: number;
  userId: string;
  kind: ActionKind;
  isAuto: boolean;
  woodExtra: WoodExtra | null;
  bitten: boolean;
  foodDelta: number;
  waterDelta: number;
  woodDelta: number;
}

export interface Consumption {
  day: number;
  survivors: number;
}
export interface VoteRecord {
  voterId: string;
  targetId: string;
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

type Row = Record<string, unknown>;

/** 住人を読む SELECT。咬まれた日の一覧を、アクションの記録から JSON の配列で添える。 */
const SELECT_PLAYERS = `SELECT p.*,
  (SELECT json_group_array(a.day) FROM actions a WHERE a.game_id = p.game_id AND a.user_id = p.user_id AND a.bitten = 1) AS bitten_days
  FROM players p`;

const toGame = (r: Row): Game => {
  return {
    id: r.id as number,
    status: r.status as GameStatus,
    weather: JSON.parse(r.weather as string) as Weather[],
    currentDay: r.current_day as number,
    outcome: (r.outcome as GameOutcome | null) ?? null,
    startedOn: r.started_on as string,
    endedOn: (r.ended_on as string | null) ?? null,
    resultTs: (r.result_ts as string | null) ?? null,
  };
};

const toDay = (r: Row): Day => {
  return {
    gameId: r.game_id as number,
    day: r.day as number,
    date: r.date as string,
    phase: r.phase as Phase,
    voteKind: (r.vote_kind as VoteKind | null) ?? null,
    eliminateCount: (r.eliminate_count as number | null) ?? null,
    morningTs: (r.morning_ts as string | null) ?? null,
    eveningTs: (r.evening_ts as string | null) ?? null,
    voteResultTs: (r.vote_result_ts as string | null) ?? null,
  };
};

const toPlayer = (r: Row): Player => {
  return {
    gameId: r.game_id as number,
    userId: r.user_id as string,
    displayName: r.display_name as string,
    joinedDay: r.joined_day as number,
    status: r.status as PlayerStatus,
    eliminatedDay: (r.eliminated_day as number | null) ?? null,
    bittenDays: JSON.parse(r.bitten_days as string) as number[],
  };
};

const toAction = (r: Row): ActionRecord => {
  return {
    gameId: r.game_id as number,
    day: r.day as number,
    userId: r.user_id as string,
    kind: r.kind as ActionKind,
    isAuto: r.is_auto === 1,
    woodExtra: (r.wood_extra as WoodExtra | null) ?? null,
    bitten: r.bitten === 1,
    foodDelta: r.food_delta as number,
    waterDelta: r.water_delta as number,
    woodDelta: r.wood_delta as number,
  };
};

/** D1 のエラーから、制約違反になった列（例: "job_runs.game_id, job_runs.day, job_runs.step"）を取り出す。 */
const constraintColumns = (error: unknown): string | null => {
  // エラーの文言は公式の仕様ではないので、見分ける処理はここだけに置く。
  const messages: string[] = [];
  let e: unknown = error;
  while (e instanceof Error) {
    messages.push(e.message);
    e = e.cause;
  }
  const match = /(?:UNIQUE|PRIMARY KEY) constraint failed: ([^:\n]+)/.exec(messages.join("\n"));
  return match ? match[1]!.trim() : null;
};

/** アクションの主キーの重複（同じ人が同じ日に2回）か。 */
export const isDuplicateActionError = (error: unknown): boolean => {
  return constraintColumns(error)?.startsWith("actions.") ?? false;
};

/**
 * 定時処理の「済んでいる」を表す制約違反か。
 * job_runs の主キー、アクティブなゲームの一意（games_one_active）、days.date の一意だけを対象にする。
 * それ以外の制約違反はバグなので、呼び出し側で投げ直す。
 */
export const isAlreadyDoneError = (error: unknown): boolean => {
  const columns = constraintColumns(error);
  if (columns === null) return false;
  // 同じ日を2回作ろうとしたときは、days の主キーと date の両方に反する。SQLite は主キーの方を報告する
  return columns.startsWith("job_runs.") || columns === "games.status" || columns === "days.date" || columns === "days.game_id, days.day";
};

export type ActionResult = { status: "ok"; joined: boolean } | { status: "already_acted" } | { status: "closed" };

/**
 * D1 の読み書きをまとめる。書き込みは文の組（D1PreparedStatement[]）を返し、呼び出し側が1つの batch で実行する。
 * queries は、この Repository が D1 を呼んだ回数（batch は1回）。1回の定時処理で50回未満に保つため。
 */
export class Repository {
  queries = 0;

  constructor(private readonly db: D1Database) {}

  // ---- 実行 ----

  async batch(statements: D1PreparedStatement[]): Promise<D1Result[]> {
    if (statements.length === 0) return [];
    this.queries++;
    return this.db.batch(statements);
  }

  private async first(sql: string, ...params: unknown[]): Promise<Row | null> {
    this.queries++;
    return this.db
      .prepare(sql)
      .bind(...params)
      .first<Row>();
  }

  private async all(sql: string, ...params: unknown[]): Promise<Row[]> {
    this.queries++;
    const result = await this.db
      .prepare(sql)
      .bind(...params)
      .all<Row>();
    return result.results;
  }

  private async run(sql: string, ...params: unknown[]): Promise<D1Result> {
    this.queries++;
    return this.db
      .prepare(sql)
      .bind(...params)
      .run();
  }

  private stmt(sql: string, ...params: unknown[]): D1PreparedStatement {
    return this.db.prepare(sql).bind(...params);
  }

  // ---- 読み取り ----

  async getActiveGame(): Promise<Game | null> {
    const row = await this.first("SELECT * FROM games WHERE status = 'active'");
    return row ? toGame(row) : null;
  }

  async getGame(gameId: number): Promise<Game | null> {
    const row = await this.first("SELECT * FROM games WHERE id = ?", gameId);
    return row ? toGame(row) : null;
  }

  /** いちばん新しいゲーム。アクティブなゲームがあれば、それになる。 */
  async getLatestGame(): Promise<Game | null> {
    const row = await this.first("SELECT * FROM games ORDER BY id DESC LIMIT 1");
    return row ? toGame(row) : null;
  }

  /** 結果をまだ投稿していない、最新の終了済みゲーム。 */
  async getLatestUnpostedFinishedGame(): Promise<Game | null> {
    const row = await this.first("SELECT * FROM games WHERE status = 'finished' AND result_ts IS NULL ORDER BY id DESC LIMIT 1");
    return row ? toGame(row) : null;
  }

  /** その日（日本時間）に終わったゲームがあるか。 */
  async hasGameEndedOn(date: string): Promise<boolean> {
    return (await this.first("SELECT 1 AS found FROM games WHERE ended_on = ? LIMIT 1", date)) !== null;
  }

  async getDayByDate(date: string): Promise<Day | null> {
    const row = await this.first("SELECT * FROM days WHERE date = ?", date);
    return row ? toDay(row) : null;
  }

  async getDay(gameId: number, day: number): Promise<Day | null> {
    const row = await this.first("SELECT * FROM days WHERE game_id = ? AND day = ?", gameId, day);
    return row ? toDay(row) : null;
  }

  async getDays(gameId: number): Promise<Day[]> {
    return (await this.all("SELECT * FROM days WHERE game_id = ? ORDER BY day", gameId)).map(toDay);
  }

  async getPlayer(gameId: number, userId: string): Promise<Player | null> {
    const row = await this.first(`${SELECT_PLAYERS} WHERE p.game_id = ? AND p.user_id = ?`, gameId, userId);
    return row ? toPlayer(row) : null;
  }

  async getPlayers(gameId: number): Promise<Player[]> {
    return (await this.all(`${SELECT_PLAYERS} WHERE p.game_id = ? ORDER BY p.rowid`, gameId)).map(toPlayer);
  }

  /** その日にもう行動したか。 */
  async hasActed(gameId: number, day: number, userId: string): Promise<boolean> {
    return (await this.first("SELECT 1 AS found FROM actions WHERE game_id = ? AND day = ? AND user_id = ?", gameId, day, userId)) !== null;
  }

  /** そのゲームに一度でも登録した人数（脱落者を含む）。 */
  async countPlayers(gameId: number): Promise<number> {
    const row = await this.first("SELECT COUNT(*) AS n FROM players WHERE game_id = ?", gameId);
    return (row?.n as number | undefined) ?? 0;
  }

  async getVotes(gameId: number, day: number): Promise<VoteRecord[]> {
    const rows = await this.all("SELECT voter_id, target_id FROM votes WHERE game_id = ? AND day = ? ORDER BY rowid", gameId, day);
    return rows.map((r) => ({ voterId: r.voter_id as string, targetId: r.target_id as string }));
  }

  async getVote(gameId: number, day: number, voterId: string): Promise<VoteRecord | null> {
    const row = await this.first(
      "SELECT voter_id, target_id FROM votes WHERE game_id = ? AND day = ? AND voter_id = ?",
      gameId,
      day,
      voterId,
    );
    return row ? { voterId: row.voter_id as string, targetId: row.target_id as string } : null;
  }

  /** ゲームの判定に使う記録を、1回の batch でまとめて読む。 */
  async loadRecords(gameId: number): Promise<GameRecords | null> {
    const [games, players, actions, consumptions] = await this.batch([
      this.stmt("SELECT * FROM games WHERE id = ?", gameId),
      this.stmt(`${SELECT_PLAYERS} WHERE p.game_id = ? ORDER BY p.rowid`, gameId),
      this.stmt("SELECT * FROM actions WHERE game_id = ? ORDER BY day, created_at, rowid", gameId),
      this.stmt("SELECT day, survivors FROM consumptions WHERE game_id = ? ORDER BY day", gameId),
    ]);
    const gameRow = (games!.results as Row[])[0];
    if (!gameRow) return null;
    return {
      game: toGame(gameRow),
      players: (players!.results as Row[]).map(toPlayer),
      actions: (actions!.results as Row[]).map(toAction),
      consumptions: (consumptions!.results as Row[]).map((r) => ({ day: r.day as number, survivors: r.survivors as number })),
    };
  }

  // ---- 書き込み（文の組を返す） ----

  /** 定時処理の二重実行の防止。状態を進める batch の先頭に置く。 */
  insertJobRun(gameId: number, day: number, step: JobStep, at: string): D1PreparedStatement {
    return this.stmt("INSERT INTO job_runs (game_id, day, step, ran_at) VALUES (?, ?, ?, ?)", gameId, day, step, at);
  }

  /** 新しいゲームと1日目を作る。ゲームの ID は同じ batch の中で、アクティブなゲームから引く。 */
  createGame(weather: Weather[], date: string): D1PreparedStatement[] {
    return [
      this.stmt("INSERT INTO games (status, weather, current_day, started_on) VALUES ('active', ?, 1, ?)", JSON.stringify(weather), date),
      this.stmt("INSERT INTO days (game_id, day, date, phase) SELECT id, 1, ?, 'action' FROM games WHERE status = 'active'", date),
    ];
  }

  /** 次の日へ進める（current_day を +1 し、新しい日を作る）。 */
  advanceDay(gameId: number, nextDay: number, date: string): D1PreparedStatement[] {
    return [
      this.stmt("UPDATE games SET current_day = ? WHERE id = ? AND current_day = ? AND status = 'active'", nextDay, gameId, nextDay - 1),
      this.stmt("INSERT INTO days (game_id, day, date, phase) VALUES (?, ?, ?, 'action')", gameId, nextDay, date),
    ];
  }

  /** phase を from から to へ進める。すでに進んでいれば0件。 */
  async changePhase(gameId: number, day: number, from: Phase, to: Phase): Promise<boolean> {
    const result = await this.run("UPDATE days SET phase = ? WHERE game_id = ? AND day = ? AND phase = ?", to, gameId, day, from);
    return result.meta.changes > 0;
  }

  setPhase(gameId: number, day: number, phase: Phase): D1PreparedStatement {
    return this.stmt("UPDATE days SET phase = ? WHERE game_id = ? AND day = ?", phase, gameId, day);
  }

  openVote(gameId: number, day: number, kind: VoteKind, eliminate: number): D1PreparedStatement {
    return this.stmt(
      "UPDATE days SET phase = 'vote', vote_kind = ?, eliminate_count = ? WHERE game_id = ? AND day = ?",
      kind,
      eliminate,
      gameId,
      day,
    );
  }

  /** 夕方の代行など、受付の条件を付けないアクションの INSERT。 */
  insertAction(gameId: number, day: number, a: NewAction): D1PreparedStatement {
    return this.stmt(
      `INSERT INTO actions (game_id, day, user_id, kind, is_auto, wood_extra, bitten, food_delta, water_delta, wood_delta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      gameId,
      day,
      a.userId,
      a.kind,
      a.isAuto ? 1 : 0,
      a.woodExtra,
      a.bitten ? 1 : 0,
      a.foodDelta,
      a.waterDelta,
      a.woodDelta,
      a.createdAt,
    );
  }

  recordConsumption(gameId: number, day: number, survivors: number): D1PreparedStatement {
    return this.stmt("INSERT INTO consumptions (game_id, day, survivors) VALUES (?, ?, ?)", gameId, day, survivors);
  }

  /** 指定した住人を脱落にする。 */
  eliminatePlayers(gameId: number, userIds: readonly string[], day: number): D1PreparedStatement[] {
    if (userIds.length === 0) return [];
    const placeholders = userIds.map(() => "?").join(", ");
    return [
      this.stmt(
        `UPDATE players SET status = 'eliminated', eliminated_day = ? WHERE game_id = ? AND status = 'alive' AND user_id IN (${placeholders})`,
        day,
        gameId,
        ...userIds,
      ),
    ];
  }

  /** 生存者全員を脱落にする（全滅、嵐で全員敗北）。 */
  eliminateAllAlive(gameId: number, day: number): D1PreparedStatement {
    return this.stmt("UPDATE players SET status = 'eliminated', eliminated_day = ? WHERE game_id = ? AND status = 'alive'", day, gameId);
  }

  /** 生存者全員を脱出にする。 */
  escapeAllAlive(gameId: number): D1PreparedStatement {
    return this.stmt("UPDATE players SET status = 'escaped' WHERE game_id = ? AND status = 'alive'", gameId);
  }

  /** ゲームを終わらせる。ended_on は処理を実行した日。同じ日の朝の処理が、新しいゲームを始めないために使う。 */
  finishGame(gameId: number, outcome: GameOutcome, endedOn: string): D1PreparedStatement {
    return this.stmt(
      "UPDATE games SET status = 'finished', outcome = ?, ended_on = ? WHERE id = ? AND status = 'active'",
      outcome,
      endedOn,
      gameId,
    );
  }

  // ---- ハンドラーの書き込み ----

  /**
   * アクションの batch。住人の登録とアクションを、
   * どちらも phase = 'action' を条件にして1つの batch で書く。
   */
  async recordAction(gameId: number, day: number, action: NewAction, join: { displayName: string } | null): Promise<ActionResult> {
    const open = "EXISTS (SELECT 1 FROM days WHERE game_id = ? AND day = ? AND phase = 'action')";
    const statements: D1PreparedStatement[] = [];
    if (join) {
      statements.push(
        this.stmt(
          `INSERT OR IGNORE INTO players (game_id, user_id, display_name, joined_day, status)
           SELECT ?, ?, ?, ?, 'alive' WHERE ${open}`,
          gameId,
          action.userId,
          join.displayName,
          day,
          gameId,
          day,
        ),
      );
    }
    statements.push(
      this.stmt(
        `INSERT INTO actions (game_id, day, user_id, kind, is_auto, wood_extra, bitten, food_delta, water_delta, wood_delta, created_at)
         SELECT ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ? WHERE ${open}`,
        gameId,
        day,
        action.userId,
        action.kind,
        action.woodExtra,
        action.bitten ? 1 : 0,
        action.foodDelta,
        action.waterDelta,
        action.woodDelta,
        action.createdAt,
        gameId,
        day,
      ),
    );

    let results: D1Result[];
    try {
      results = await this.batch(statements);
    } catch (e) {
      if (isDuplicateActionError(e)) return { status: "already_acted" };
      throw e;
    }
    const actionResult = results[join ? 1 : 0]!;
    if (actionResult.meta.changes === 0) return { status: "closed" };
    return { status: "ok", joined: join !== null && results[0]!.meta.changes > 0 };
  }

  /** 投票の上書き保存。phase = 'vote' のときだけ書く。保存できたら true。 */
  async upsertVote(gameId: number, day: number, voterId: string, targetId: string, at: string): Promise<boolean> {
    const result = await this.run(
      `INSERT INTO votes (game_id, day, voter_id, target_id, updated_at)
       SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM days WHERE game_id = ? AND day = ? AND phase = 'vote')
       ON CONFLICT (game_id, day, voter_id) DO UPDATE SET target_id = excluded.target_id, updated_at = excluded.updated_at`,
      gameId,
      day,
      voterId,
      targetId,
      at,
      gameId,
      day,
    );
    return result.meta.changes > 0;
  }

  // ---- 投稿の ts ----

  async setMorningTs(gameId: number, day: number, ts: string): Promise<void> {
    await this.run("UPDATE days SET morning_ts = ? WHERE game_id = ? AND day = ?", ts, gameId, day);
  }

  async setEveningTs(gameId: number, day: number, ts: string): Promise<void> {
    await this.run("UPDATE days SET evening_ts = ? WHERE game_id = ? AND day = ?", ts, gameId, day);
  }

  async setVoteResultTs(gameId: number, day: number, ts: string): Promise<void> {
    await this.run("UPDATE days SET vote_result_ts = ? WHERE game_id = ? AND day = ?", ts, gameId, day);
  }

  async setResultTs(gameId: number, ts: string): Promise<void> {
    await this.run("UPDATE games SET result_ts = ? WHERE id = ?", ts, gameId);
  }
}
