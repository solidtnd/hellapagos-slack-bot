-- ヘルパゴス Slack bot のスキーマ
-- 在庫は数値で上書きせず、記録の合計として求める。
-- 時刻は SQL の datetime('now') を使わず、アプリの Clock から渡す。

-- ゲーム
CREATE TABLE games (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  status       TEXT    NOT NULL CHECK (status IN ('active', 'finished')),
  weather      TEXT    NOT NULL,   -- JSON 配列。12日分の天気（[{"water":2,"hurricane":false}, ...]）
  current_day  INTEGER NOT NULL CHECK (current_day BETWEEN 1 AND 12),
  outcome      TEXT    CHECK (outcome IN ('escaped', 'all_dead', 'hurricane_lost', 'no_players')),
  started_on   TEXT    NOT NULL,   -- 日本時間の日付 YYYY-MM-DD
  ended_on     TEXT,               -- ゲームを終わらせた処理を実行した日（日本時間）。この日は新しいゲームを始めない
  result_ts    TEXT                -- ゲームの結果の投稿の ts
);
-- アクティブなゲームは常に1つだけ
CREATE UNIQUE INDEX games_one_active ON games(status) WHERE status = 'active';

-- 日ごとの状態
CREATE TABLE days (
  game_id          INTEGER NOT NULL REFERENCES games(id),
  day              INTEGER NOT NULL,
  date             TEXT    NOT NULL UNIQUE,   -- 日本時間の日付。1日に作る日は1つだけ
  phase            TEXT    NOT NULL
                   CHECK (phase IN ('action', 'closing', 'vote', 'tallying', 'closed')),
  vote_kind        TEXT    CHECK (vote_kind IN ('shortage', 'hurricane')),
  eliminate_count  INTEGER,            -- 投票で脱落させる人数 N
  morning_ts       TEXT,               -- 朝の投稿の ts（スレッドの親）
  evening_ts       TEXT,               -- 夕方の投稿の ts（投票ボタン付き）
  vote_result_ts   TEXT,               -- 投票の結果の投稿の ts
  PRIMARY KEY (game_id, day)
);

-- 参加者
CREATE TABLE players (
  game_id         INTEGER NOT NULL REFERENCES games(id),
  user_id         TEXT    NOT NULL,   -- Slack のユーザーID
  display_name    TEXT    NOT NULL,   -- 登録時に取得した表示名
  joined_day      INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('alive', 'eliminated', 'escaped')),
  eliminated_day  INTEGER,
  PRIMARY KEY (game_id, user_id)
);

-- アクション（1人1日1回は主キーで保証する）
CREATE TABLE actions (
  game_id      INTEGER NOT NULL,
  day          INTEGER NOT NULL,
  user_id      TEXT    NOT NULL,
  kind         TEXT    NOT NULL CHECK (kind IN ('fish', 'water', 'wood')),
  is_auto      INTEGER NOT NULL DEFAULT 0,   -- 1 なら bot による代行
  wood_extra   INTEGER,                      -- 伐採で追加に挑戦した数（0〜5）
  bitten       INTEGER NOT NULL DEFAULT 0,
  food_delta   INTEGER NOT NULL DEFAULT 0,
  water_delta  INTEGER NOT NULL DEFAULT 0,
  wood_delta   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL,
  PRIMARY KEY (game_id, day, user_id)
);

-- 日ごとの消費（その日に食料と水を消費した人数）
CREATE TABLE consumptions (
  game_id    INTEGER NOT NULL,
  day        INTEGER NOT NULL,
  survivors  INTEGER NOT NULL,
  PRIMARY KEY (game_id, day)
);

-- 投票（締め切りまで変更できるので、同じ主キーで上書きする）
CREATE TABLE votes (
  game_id     INTEGER NOT NULL,
  day         INTEGER NOT NULL,
  voter_id    TEXT    NOT NULL,
  target_id   TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  PRIMARY KEY (game_id, day, voter_id)
);

-- 定時処理の二重実行の防止。状態を進める batch の先頭で INSERT する。
-- 同じ組が2回入ると主キーの重複で batch 全体が取り消されるので、2回目は「済んでいる」と分かる。
CREATE TABLE job_runs (
  game_id  INTEGER NOT NULL,
  day      INTEGER NOT NULL,
  step     TEXT    NOT NULL CHECK (step IN ('evening', 'tally', 'advance')),
  ran_at   TEXT    NOT NULL,
  PRIMARY KEY (game_id, day, step)
);

-- App Home の集計結果（次のゲームが終わるまで使い回す）。
-- 消しても、次に App Home が開かれたときに作り直される。
CREATE TABLE saved_stats (
  id            TEXT    PRIMARY KEY,  -- 集計の種類（games, people, trends）
  content       TEXT    NOT NULL,     -- 集計値の JSON
  last_game_id  INTEGER NOT NULL,     -- 何ゲーム目までの集計か。終わったゲームがなければ 0
  version       INTEGER NOT NULL      -- 集計の中身のバージョン番号
);
