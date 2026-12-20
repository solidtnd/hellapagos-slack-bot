import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isBusinessDay, jstDate, jstDateTime, nextBusinessDay, nextJobTime, nextJobTimeFrom, nextMorning } from "../../src/calendar";

describe("日本時間の日付", () => {
  it("UTC 14:59 はまだ同じ日、15:00 で翌日になる", () => {
    expect(jstDate(new Date("2026-12-14T14:59:00Z"))).toBe("2026-12-14");
    expect(jstDate(new Date("2026-12-14T15:00:00Z"))).toBe("2026-12-15");
  });

  it("日本時間の日付と時刻から、その瞬間を作る", () => {
    expect(jstDateTime("2026-12-15", 9).toISOString()).toBe("2026-12-15T00:00:00.000Z");
    expect(jstDateTime("2026-12-15", 17).toISOString()).toBe("2026-12-15T08:00:00.000Z");
  });
});

describe("営業日", () => {
  it("成人の日（2027-01-11）は休業日", () => {
    expect(isBusinessDay("2027-01-11")).toBe(false);
  });

  it("年末年始（12/29〜1/3）は休業日", () => {
    expect(isBusinessDay("2026-12-29")).toBe(false);
    expect(isBusinessDay("2026-12-30")).toBe(false);
    expect(isBusinessDay("2026-12-31")).toBe(false);
    expect(isBusinessDay("2027-01-01")).toBe(false);
    expect(isBusinessDay("2027-01-03")).toBe(false);
  });

  it("2026-12-28 と 2027-01-04 は営業日", () => {
    expect(isBusinessDay("2026-12-28")).toBe(true);
    expect(isBusinessDay("2027-01-04")).toBe(true);
  });

  it("土曜と日曜は休業日", () => {
    expect(isBusinessDay("2026-12-19")).toBe(false);
    expect(isBusinessDay("2026-12-20")).toBe(false);
    expect(isBusinessDay("2026-12-18")).toBe(true);
  });

  it("次の営業日は休業日を飛ばす", () => {
    expect(nextBusinessDay("2026-12-18")).toBe("2026-12-21");
    expect(nextBusinessDay("2026-12-28")).toBe("2027-01-04");
  });
});

describe("次の 9:00", () => {
  it("金曜 17:00 の次の 9:00 は翌週の月曜", () => {
    expect(nextMorning(jstDateTime("2026-12-11", 17))).toEqual(jstDateTime("2026-12-14", 9));
  });

  it("翌週の月曜が祝日なら火曜", () => {
    expect(nextMorning(jstDateTime("2027-01-08", 17))).toEqual(jstDateTime("2027-01-12", 9));
  });

  it("2026-12-25（金）17:00 の次の 9:00 は 2026-12-28（月）", () => {
    expect(nextMorning(jstDateTime("2026-12-25", 17))).toEqual(jstDateTime("2026-12-28", 9));
  });

  it("2026-12-28 17:00 の次の 9:00 は 2027-01-04", () => {
    expect(nextMorning(jstDateTime("2026-12-28", 17))).toEqual(jstDateTime("2027-01-04", 9));
  });

  it("営業日の朝 8:00 なら、その日の 9:00", () => {
    expect(nextMorning(jstDateTime("2026-12-15", 8))).toEqual(jstDateTime("2026-12-15", 9));
  });
});

describe("次の定時（9:00 か 17:00）", () => {
  it("9:00 の次は同じ日の 17:00", () => {
    expect(nextJobTime(jstDateTime("2026-12-15", 9))).toEqual(jstDateTime("2026-12-15", 17));
  });

  it("17:00 の次は次の営業日の 9:00", () => {
    expect(nextJobTime(jstDateTime("2026-12-18", 17))).toEqual(jstDateTime("2026-12-21", 9));
  });

  it("休業日の昼なら、次の営業日の 9:00", () => {
    expect(nextJobTime(jstDateTime("2026-12-19", 12))).toEqual(jstDateTime("2026-12-21", 9));
  });
});

describe("ある時刻より後で、別の時刻以後の、最初の定時", () => {
  it("前の定時が2日前でも、今日の 10:00 以後の定時（今日の 17:00）になる", () => {
    expect(nextJobTimeFrom(jstDateTime("2026-12-14", 17), jstDateTime("2026-12-16", 10))).toEqual(jstDateTime("2026-12-16", 17));
  });

  it("今日の 9:00 からなら、今日の 9:00 そのものになる", () => {
    expect(nextJobTimeFrom(jstDateTime("2026-12-16", 8), jstDateTime("2026-12-16", 9))).toEqual(jstDateTime("2026-12-16", 9));
  });

  it("前の定時が今日の 9:00 なら、今日の 9:00 からでも次の 17:00 になる", () => {
    expect(nextJobTimeFrom(jstDateTime("2026-12-16", 9), jstDateTime("2026-12-16", 9))).toEqual(jstDateTime("2026-12-16", 17));
  });

  it("前の定時が先の金曜 17:00 なら、その次の営業日の 9:00 になる", () => {
    // 2027-01-11（月）は成人の日なので、火曜の 9:00
    expect(nextJobTimeFrom(jstDateTime("2027-01-08", 17), jstDateTime("2026-12-16", 10))).toEqual(jstDateTime("2027-01-12", 9));
  });
});

describe("日付と定時の性質", () => {
  // 祝日のデータがある範囲で、日付と瞬間を作る。
  const MIN = new Date("2000-01-01T00:00:00+09:00");
  const MAX = new Date("2049-12-31T23:59:59+09:00");
  const anyInstant = fc.date({ min: MIN, max: MAX, noInvalidDate: true });
  const date = anyInstant.map(jstDate);
  // ランダムな瞬間は定時ちょうどにほぼならないので、定時の直前、ちょうど、直後も作る。
  const nearJobTime = fc
    .tuple(date, fc.constantFrom(9, 17), fc.constantFrom(-1, 0, 1))
    .map(([d, hour, ms]) => new Date(jstDateTime(d, hour).getTime() + ms));
  const instant = fc.oneof(anyInstant, nearJobTime);

  /** from の翌日から to の前日までの日付。 */
  function datesBetween(from: string, to: string): string[] {
    const dates: string[] = [];
    for (let d = new Date(`${from}T00:00:00Z`); ; ) {
      d.setUTCDate(d.getUTCDate() + 1);
      const s = d.toISOString().slice(0, 10);
      if (s >= to) return dates;
      dates.push(s);
    }
  }

  /** その瞬間より後で、to より前にある営業日の定時。 */
  function jobTimesBetween(from: Date, to: Date, hours: number[]): Date[] {
    return [jstDate(from), ...datesBetween(jstDate(from), jstDate(to)), jstDate(to)]
      .filter(isBusinessDay)
      .flatMap((d) => hours.map((h) => jstDateTime(d, h)))
      .filter((t) => from < t && t < to);
  }

  it("日本時間の日付と時刻から作った瞬間の日付は、元の日付", async () => {
    await fc.assert(
      fc.property(date, fc.integer({ min: 0, max: 23 }), (d, hour) => {
        expect(jstDate(jstDateTime(d, hour))).toBe(d);
      }),
    );
  });

  it("after より後で from 以後の最初の定時は、営業日の定時で、条件を満たす定時をそれより前に挟まない", async () => {
    await fc.assert(
      fc.property(instant, instant, (after, from) => {
        const next = nextJobTimeFrom(after, from);
        expect(next > after && next >= from).toBe(true);
        expect(isBusinessDay(jstDate(next))).toBe(true);
        expect([jstDateTime(jstDate(next), 9), jstDateTime(jstDate(next), 17)]).toContainEqual(next);
        const lower = new Date(Math.max(after.getTime(), from.getTime() - 1));
        expect(jobTimesBetween(lower, next, [9, 17])).toEqual([]);
      }),
    );
  });

  it("次の営業日は、その日より後の営業日で、間に営業日を挟まない", async () => {
    await fc.assert(
      fc.property(date, (d) => {
        const next = nextBusinessDay(d);
        expect(next > d).toBe(true);
        expect(isBusinessDay(next)).toBe(true);
        expect(datesBetween(d, next).filter(isBusinessDay)).toEqual([]);
      }),
    );
  });

  it("次の 9:00 は、その瞬間より後の営業日の 9:00 で、間に営業日の 9:00 を挟まない", async () => {
    await fc.assert(
      fc.property(instant, (t) => {
        const next = nextMorning(t);
        expect(next > t).toBe(true);
        expect(isBusinessDay(jstDate(next))).toBe(true);
        expect(next).toEqual(jstDateTime(jstDate(next), 9));
        expect(jobTimesBetween(t, next, [9])).toEqual([]);
      }),
    );
  });

  it("次の定時は、その瞬間より後の営業日の 9:00 か 17:00 で、間に定時を挟まない", async () => {
    await fc.assert(
      fc.property(instant, (t) => {
        const next = nextJobTime(t);
        expect(next > t).toBe(true);
        expect(isBusinessDay(jstDate(next))).toBe(true);
        expect([jstDateTime(jstDate(next), 9), jstDateTime(jstDate(next), 17)]).toContainEqual(next);
        expect(jobTimesBetween(t, next, [9, 17])).toEqual([]);
      }),
    );
  });
});
