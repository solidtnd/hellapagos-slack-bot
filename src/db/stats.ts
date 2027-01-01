import { MAX_WOOD_EXTRA, type ActionKind } from "@/game/constants";
import type { GameBest, GameStats, MyStats, PersonStats, Trends } from "@/game/stats";
import { raftSeats } from "@/game/stock";
import type { GameOutcome } from "@/game/survival";
import type { Row } from "./records";

/**
 * 保存する集計のバージョン番号。games()、people()、trends() の返り値の形か、値の求め方（いかだの席数の式など、
 * ほかのファイルにあるものも含む）を変えたら1つ上げる。
 * 上げないと、変える前に保存した集計が、次のゲームが終わるまで使われる。
 */
const STATS_VERSION = 1;

/**
 * 終わったゲームの記録の集計。進行中のゲームの情報が漏れないよう、どの SQL も status = 'finished' に限る。
 * 全ゲームの集計は読む行が多く、開くたびにすると D1 の1日の読み取り上限に響くので、保存して次のゲームが終わるまで使い回す。
 * 1人の記録は読む行が少ないので、毎回集計する。
 * 集計の SQL は、終わったゲームから主キーで引き、結合の順が変わって表の全体を読まないように
 * CROSS JOIN（SQLite では、書いた順に結合する指定になる）で書く。
 */
export class StatsRepository {
  constructor(private readonly db: D1Database) {}

  async hasFinishedGame(): Promise<boolean> {
    return (await this.db.prepare("SELECT 1 AS found FROM games WHERE status = 'finished' LIMIT 1").first()) !== null;
  }

  /** 終わったゲームの全件。新しい順。 */
  games(): Promise<GameStats[]> {
    return this.savedOr("games", () => this.collectGames());
  }

  /** 終わったゲームに参加したことのある全員。 */
  people(): Promise<PersonStats[]> {
    return this.savedOr("people", () => this.collectPeople());
  }

  trends(): Promise<Trends> {
    return this.savedOr("trends", () => this.collectTrends());
  }

  /** 1人の記録。終わったゲームに参加したことがなければ null。 */
  async person(userId: string): Promise<MyStats | null> {
    const [games, actions] = await this.db.batch<Row>([this.db.prepare(MY_GAMES).bind(userId), this.db.prepare(MY_ACTIONS).bind(userId)]);
    const g = games!.results[0]!;
    const a = actions!.results[0]!;
    if (g.joined === 0) return null;
    return {
      joined: g.joined as number,
      escaped: g.escaped as number,
      votedOut: g.voted_out as number,
      food: a.food as number,
      water: a.water as number,
      wood: a.wood as number,
      bitten: a.bitten as number,
    };
  }

  /** 最後に終わったゲームまでの集計が保存されていればそれを返し、なければ集計して保存する。 */
  private async savedOr<T>(id: string, collect: () => Promise<T>): Promise<T> {
    // ゲームの番号は集計の前に読む。後に読むと、集計の途中で終わったゲームを含まない結果が、含むものとして残る
    const saved = await this.db.prepare(SAVED).bind(id, STATS_VERSION).first<{ last_game_id: number; content: string | null }>();
    const { last_game_id: lastGameId, content } = saved!;
    if (content !== null) return JSON.parse(content) as T;
    const result = await collect();
    await this.db.prepare(SAVE).bind(id, JSON.stringify(result), lastGameId, STATS_VERSION).run();
    return result;
  }

  private async collectGames(): Promise<GameStats[]> {
    const { results } = await this.db.prepare(GAMES).all<Row>();
    return results.map((r) => ({
      id: r.id as number,
      outcome: r.outcome as GameOutcome,
      days: r.current_day as number,
      startedOn: r.started_on as string,
      endedOn: r.ended_on as string,
      players: r.players as number,
      escaped: r.escaped as number,
      food: r.food as number,
      water: r.water as number,
      wood: r.wood as number,
      rafts: raftSeats(r.wood as number),
    }));
  }

  private async collectPeople(): Promise<PersonStats[]> {
    const [people, actions, firsts, calls] = await this.db.batch<Row>([
      this.db.prepare(PEOPLE),
      this.db.prepare(PEOPLE_ACTIONS),
      this.db.prepare(FIRST_ACTS),
      this.db.prepare(CLOSEST_CALLS),
    ]);
    const byUser = (result: D1Result<Row> | undefined) => new Map(result!.results.map((r) => [r.user_id, r as Record<string, number>]));
    const actionsOf = byUser(actions);
    const firstsOf = byUser(firsts);
    const callsOf = byUser(calls);
    return people!.results.map((p) => {
      const a = actionsOf.get(p.user_id);
      const call = callsOf.get(p.user_id);
      return {
        name: p.name as string,
        joined: p.joined as number,
        escaped: p.escaped as number,
        votedOut: p.voted_out as number,
        bitten: a?.bitten ?? 0,
        extraTotal: a?.extra_total ?? 0,
        bigWins: a?.big_wins ?? 0,
        firstActs: firstsOf.get(p.user_id)?.n ?? 0,
        bestFood: a ? toBest(a.best_food!) : null,
        bestWater: a ? toBest(a.best_water!) : null,
        bestWood: a ? toBest(a.best_wood!) : null,
        closestCall: call ? toBest(call.best_votes!) : null,
      };
    });
  }

  private async collectTrends(): Promise<Trends> {
    const [actions, hurricanes, votedOut] = await this.db.batch<Row>([
      this.db.prepare(TREND_ACTIONS),
      this.db.prepare(TREND_HURRICANES),
      this.db.prepare(TREND_VOTED_OUT),
    ]);
    const counts = new Map<ActionKind, number>();
    for (const r of actions!.results) {
      const kind = r.kind as ActionKind;
      counts.set(kind, (counts.get(kind) ?? 0) + (r.n as number));
    }
    const byDay = (rows: Row[]) => rows.map((r) => ({ day: r.day as number, count: r.n as number }));
    return {
      wood: actions!.results
        .filter((r) => r.kind === "wood")
        .map((r) => ({ extra: r.wood_extra as number, tries: r.n as number, safe: r.safe as number })),
      actions: [...counts].map(([kind, count]) => ({ kind, count })),
      hurricaneDays: byDay(hurricanes!.results),
      votedOutDays: byDay(votedOut!.results),
    };
  }
}

/** 終わったゲームがなければ、番号は 0 にする。番号の新しい順に探すので、読むのは進行中のゲームを含めて2行まで。 */
const SAVED = `
  SELECT l.last_game_id, s.content
  FROM (SELECT COALESCE((SELECT id FROM games WHERE status = 'finished' ORDER BY id DESC LIMIT 1), 0) AS last_game_id) l
    LEFT JOIN saved_stats s ON s.id = ? AND s.last_game_id = l.last_game_id AND s.version = ?`;

const SAVE = "INSERT OR REPLACE INTO saved_stats (id, content, last_game_id, version) VALUES (?, ?, ?, ?)";

const GAMES = `
  WITH p AS (
    SELECT g.id, COUNT(*) AS players, SUM(p.status = 'escaped') AS escaped
    FROM games g CROSS JOIN players p ON p.game_id = g.id
    WHERE g.status = 'finished' GROUP BY g.id
  ), a AS (
    SELECT g.id, SUM(a.food_delta) AS food, SUM(a.water_delta) AS water, SUM(a.wood_delta) AS wood
    FROM games g CROSS JOIN actions a ON a.game_id = g.id
    WHERE g.status = 'finished' GROUP BY g.id
  )
  SELECT g.id, g.outcome, g.current_day, g.started_on, g.ended_on,
    COALESCE(p.players, 0) AS players, COALESCE(p.escaped, 0) AS escaped,
    COALESCE(a.food, 0) AS food, COALESCE(a.water, 0) AS water, COALESCE(a.wood, 0) AS wood
  FROM games g LEFT JOIN p ON p.id = g.id LEFT JOIN a ON a.id = g.id
  WHERE g.status = 'finished' ORDER BY g.id DESC`;

/**
 * 投票で脱落したか。参加者の status は投票と全滅を区別しないが、投票のあった日にだけ vote_kind が入り、
 * 全滅と嵐での全員敗北は投票なしで終わるので、脱落した日の vote_kind で見分けられる。
 */
const IS_VOTED_OUT = "p.status = 'eliminated' AND d.vote_kind IS NOT NULL";
const VOTED_OUT = `SUM(${IS_VOTED_OUT}) AS voted_out`;

/** SQLite では MAX が1つだけのとき、集約していない列（表示名）は、その最大値の行の値になる。 */
const PEOPLE = `
  SELECT p.user_id, MAX(g.id), p.display_name AS name,
    COUNT(*) AS joined, SUM(p.status = 'escaped') AS escaped, ${VOTED_OUT}
  FROM games g CROSS JOIN players p ON p.game_id = g.id
    LEFT JOIN days d ON d.game_id = p.game_id AND d.day = p.eliminated_day
  WHERE g.status = 'finished' GROUP BY p.user_id`;

/**
 * 記録が最大のゲームを、記録と一緒に取るための値。「記録 × GAME_ID_SPAN + ゲームの番号」の最大を取り、toBest で2つに戻す。
 * 記録が同じなら新しいゲームになる。窓関数でも書けるが、並べ替えた行も D1 の読み取りに数えられて増えるので使わない。
 */
const GAME_ID_SPAN = 1_000_000;
const maxWithGame = (value: string, gameId: string) => `MAX(${value} * ${GAME_ID_SPAN} + ${gameId})`;
const toBest = (encoded: number): GameBest => ({ value: Math.floor(encoded / GAME_ID_SPAN), gameId: encoded % GAME_ID_SPAN });

/** 人ごとのアクションの合計と、1ゲームでの最多。 */
const PEOPLE_ACTIONS = `
  WITH per_game AS (
    SELECT a.user_id, g.id AS game_id, SUM(a.food_delta) AS food, SUM(a.water_delta) AS water, SUM(a.wood_delta) AS wood,
      SUM(a.bitten) AS bitten, SUM(COALESCE(a.wood_extra, 0)) AS extra_total, SUM(a.wood_extra IS ${MAX_WOOD_EXTRA} AND a.bitten = 0) AS big_wins
    FROM games g CROSS JOIN actions a ON a.game_id = g.id
    WHERE g.status = 'finished' AND a.is_auto = 0 GROUP BY g.id, a.user_id
  )
  SELECT user_id, SUM(bitten) AS bitten, SUM(extra_total) AS extra_total, SUM(big_wins) AS big_wins,
    ${maxWithGame("food", "game_id")} AS best_food, ${maxWithGame("water", "game_id")} AS best_water,
    ${maxWithGame("wood", "game_id")} AS best_wood
  FROM per_game GROUP BY user_id`;

/**
 * その日最初にアクションした回数。同じ時刻なら、先に書かれた行を取る。
 * SQLite では MIN が1つだけのとき、集約していない列（ユーザーID）は、その最小値の行の値になる。
 */
const FIRST_ACTS = `
  SELECT user_id, COUNT(*) AS n FROM (
    SELECT a.user_id, MIN(a.created_at || printf('%012d', a.rowid))
    FROM games g CROSS JOIN actions a ON a.game_id = g.id
    WHERE g.status = 'finished' AND a.is_auto = 0 GROUP BY g.id, a.day
  ) GROUP BY user_id`;

/** 脱落しなかった投票での、人ごとの最も多い得票。誰が投票したかは返さない。 */
const CLOSEST_CALLS = `
  WITH counted AS (
    SELECT g.id AS game_id, v.day, v.target_id, COUNT(*) AS votes
    FROM games g CROSS JOIN votes v ON v.game_id = g.id
    WHERE g.status = 'finished' GROUP BY g.id, v.day, v.target_id
  )
  SELECT p.user_id, ${maxWithGame("c.votes", "c.game_id")} AS best_votes
  FROM counted c CROSS JOIN players p ON p.game_id = c.game_id AND p.user_id = c.target_id
  WHERE p.eliminated_day IS NOT c.day GROUP BY p.user_id`;

const MY_GAMES = `
  SELECT COUNT(*) AS joined, COALESCE(SUM(p.status = 'escaped'), 0) AS escaped, ${VOTED_OUT}
  FROM games g CROSS JOIN players p ON p.game_id = g.id AND p.user_id = ?
    LEFT JOIN days d ON d.game_id = p.game_id AND d.day = p.eliminated_day
  WHERE g.status = 'finished'`;

/** actions の主キーは (game_id, day, user_id) なので、日を挟むと本人の行だけを引ける。 */
const MY_ACTIONS = `
  SELECT COALESCE(SUM(a.food_delta), 0) AS food, COALESCE(SUM(a.water_delta), 0) AS water,
    COALESCE(SUM(a.wood_delta), 0) AS wood, COALESCE(SUM(a.bitten), 0) AS bitten
  FROM games g CROSS JOIN players p ON p.game_id = g.id AND p.user_id = ?
    CROSS JOIN days d ON d.game_id = g.id
    CROSS JOIN actions a ON a.game_id = d.game_id AND a.day = d.day AND a.user_id = p.user_id
  WHERE g.status = 'finished' AND a.is_auto = 0`;

const TREND_ACTIONS = `
  SELECT a.kind, a.wood_extra, COUNT(*) AS n, SUM(a.bitten = 0) AS safe
  FROM games g CROSS JOIN actions a ON a.game_id = g.id
  WHERE g.status = 'finished' AND a.is_auto = 0
  GROUP BY a.kind, a.wood_extra ORDER BY a.kind, a.wood_extra`;

/** 天気は1日目からの配列なので、添字に1を足すと何日目かになる。嵐の日まで続いたゲームだけを数える。 */
const TREND_HURRICANES = `
  SELECT w.key + 1 AS day, COUNT(*) AS n
  FROM games g CROSS JOIN json_each(g.weather) w
  WHERE g.status = 'finished' AND w.value ->> '$.hurricane' = 1 AND w.key + 1 <= g.current_day
  GROUP BY day ORDER BY day`;

const TREND_VOTED_OUT = `
  SELECT p.eliminated_day AS day, COUNT(*) AS n
  FROM games g CROSS JOIN players p ON p.game_id = g.id
    CROSS JOIN days d ON d.game_id = p.game_id AND d.day = p.eliminated_day
  WHERE g.status = 'finished' AND ${IS_VOTED_OUT}
  GROUP BY day ORDER BY day`;
