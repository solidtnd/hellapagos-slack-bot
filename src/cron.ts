/**
 * 定時処理を起動する cron（UTC）。cloudflare.config.ts の triggers と index.ts の振り分けが、同じ値を使う。
 * 曜日は名前で書く。Cloudflare の番号は 1 が日曜なので、1-5 と書くと日〜木になる。
 */
export const CRON = {
  /** 日本時間の平日 9:00。 */
  morning: "0 0 * * MON-FRI",
  /** 日本時間の平日 17:00。 */
  evening: "0 8 * * MON-FRI",
  /** 開発用。日本時間の平日 9:00〜18:00 に毎時起動し、仮の時刻を次の定時へ進める。 */
  virtualClock: "0 0-9 * * MON-FRI",
} as const;
