/**
 * Worker のバインディング。`Env`（DB、CHANNEL_ID）は cloudflare.config.ts から `cf workers types` で作る。
 * MOCK は .dev.vars にだけ書くので `Env` には入らない。ここで省略可能として足す。"1" でなければモックには届かない。
 */
export type AppEnv = Env & {
  MOCK?: string;
};
