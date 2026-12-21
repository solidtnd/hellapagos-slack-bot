import holiday_jp from "@holiday-jp/holiday_jp";

/**
 * 今の時刻を返す。定時処理とハンドラーは、Date.now() ではなくこれを使う。
 * 本番はシステム時計、テストとモックは決めた時刻を返す。
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

/** 決まった時刻を返す Clock。 */
export const fixedClock = (instant: Date): Clock => {
  return { now: () => new Date(instant.getTime()) };
};

/** 定時処理の時刻（日本時間）。 */
export const MORNING_HOUR = 9;
export const EVENING_HOUR = 17;

const JST_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * 日本時間の日付 `YYYY-MM-DD`。
 * Workers の本番は UTC、手元の workerd は Windows の時刻帯で動くため、getDate() などは使わない。
 */
export const jstDate = (instant: Date): string => {
  const parts = Object.fromEntries(JST_DATE_FORMAT.formatToParts(instant).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

/** 日本時間の日付と時刻（時）から、その瞬間を作る。 */
export const jstDateTime = (date: string, hour: number): Date => {
  return new Date(`${date}T${String(hour).padStart(2, "0")}:00:00+09:00`);
};

/** 日付の文字列に日数を足す。 */
const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const isYearEndHoliday = (date: string): boolean => {
  const monthDay = date.slice(5);
  return monthDay >= "12-29" || monthDay <= "01-03";
};

/** 営業日か。土日、日本の祝日、年末年始（12/29〜1/3）は休業日。 */
export const isBusinessDay = (date: string): boolean => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  if (isYearEndHoliday(date)) return false;
  // 文字列で渡す。Date を渡すとローカル時刻の日付で判定されてしまう。
  return !holiday_jp.isHoliday(date);
};

/** その日より後の、最初の営業日。 */
export const nextBusinessDay = (date: string): string => {
  let d = addDays(date, 1);
  while (!isBusinessDay(d)) d = addDays(d, 1);
  return d;
};

/** その瞬間より後の、最初の営業日の 9:00（日本時間）。 */
export const nextMorning = (instant: Date): Date => {
  const today = jstDate(instant);
  const todayMorning = jstDateTime(today, MORNING_HOUR);
  if (isBusinessDay(today) && instant < todayMorning) return todayMorning;
  return jstDateTime(nextBusinessDay(today), MORNING_HOUR);
};

/** その瞬間より後の、最初の定時（営業日の 9:00 か 17:00）。 */
export const nextJobTime = (instant: Date): Date => {
  const today = jstDate(instant);
  if (isBusinessDay(today)) {
    for (const hour of [MORNING_HOUR, EVENING_HOUR]) {
      const at = jstDateTime(today, hour);
      if (instant < at) return at;
    }
  }
  return jstDateTime(nextBusinessDay(today), MORNING_HOUR);
};

/** after より後で、from ちょうどかそれより後の、最初の定時。 */
export const nextJobTimeFrom = (after: Date, from: Date): Date => {
  const justBefore = new Date(from.getTime() - 1);
  return nextJobTime(after > justBefore ? after : justBefore);
};
