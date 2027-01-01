/**
 * Worker のバインディング。`Env`（DB、CHANNEL_ID、TEAM_ID、APP_ID）は cloudflare.config.ts から `cf workers types` で作る。
 * MOCK は .dev.vars にだけ書くので `Env` には入らない。ここで省略可能として足す。"1" でなければモックには届かない。
 * Slack の secret も cloudflare.config.ts では宣言せず、ここで足す。宣言すると、ローカルの開発で
 * .dev.vars のうち宣言していないキー（MOCK）が読まれなくなり、secret が未登録の Worker へのデプロイも止まるため。
 * 値は、Worker には `cf workers secrets update` で、ローカルには .dev.vars で登録する。
 */
export type AppEnv = Env & {
  MOCK?: string;
  SLACK_BOT_TOKEN: string;
  SLACK_SIGNING_SECRET: string;
};
