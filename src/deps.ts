import type { Clock } from "./calendar";
import { Repository } from "./db/repository";
import { StatsRepository } from "./db/stats";
import type { AppEnv } from "./env";
import type { Rng } from "./game/random";
import { cryptoRng } from "./game/random";
import type { SlackPort } from "./slack/port";

/**
 * ハンドラーと定時処理が使うもの。本番、テスト、モックで組み合わせだけを変える。
 */
export interface Deps {
  repo: Repository;
  stats: StatsRepository;
  slack: SlackPort;
  clock: Clock;
  rng: Rng;
  /** 投稿先のチャンネル ID。 */
  channelId: string;
  /** このアプリの App Home を開くリンク。 */
  homeUrl: string;
}

/** 本番とモックの deps。違うのは SlackPort と時計だけ。 */
export const createDeps = <S extends SlackPort>(env: AppEnv, clock: Clock, slack: S): Deps & { slack: S } => {
  return {
    repo: new Repository(env.DB),
    stats: new StatsRepository(env.DB),
    slack,
    clock,
    rng: cryptoRng,
    channelId: env.CHANNEL_ID,
    homeUrl: `slack://app?team=${env.TEAM_ID}&id=${env.APP_ID}&tab=home`,
  };
};
