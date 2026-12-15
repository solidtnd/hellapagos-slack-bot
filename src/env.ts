/**
 * Worker のバインディング。`Env`（DB、CHANNEL_ID）は wrangler.jsonc から `wrangler types` で作る。
 * MOCK は .dev.vars にだけ書くので、ここでは省略可能にする。"1" でなければモックには届かない。
 */
export type AppEnv = Omit<Env, "MOCK"> & {
  MOCK?: string;
};
