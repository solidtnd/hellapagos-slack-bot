import { describe, expect, it } from "vitest";
import { isBusinessDay, jstDate, jstDateTime, nextBusinessDay, nextJobTime, nextMorning } from "../../src/calendar";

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
