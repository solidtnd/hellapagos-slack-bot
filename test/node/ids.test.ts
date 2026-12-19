import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeDayRef, encodeDayRef } from "../../src/slack/ids";

// g と d を持つが、値が整数とは限らない JSON。正しい値と紛らわしい値を作る。
const dayRefLike = fc
  .record({ g: fc.oneof(fc.integer(), fc.jsonValue()), d: fc.oneof(fc.integer(), fc.jsonValue()) }, { requiredKeys: [] })
  .map((v) => JSON.stringify(v));

describe("ボタンとモーダルのゲームと日", () => {
  it("書き出した値を読むと、元のゲームと日に戻る", async () => {
    await fc.assert(
      fc.property(fc.record({ gameId: fc.nat(), day: fc.integer({ min: 1, max: 12 }) }), (ref) => {
        expect(decodeDayRef(encodeDayRef(ref))).toEqual(ref);
      }),
    );
  });

  // ボタンの value は外から届くので、どんな値でも例外を投げずに読めるか null を返す。
  it("どんな文字列でも例外を投げず、整数のゲームと日か null を返す", async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), dayRefLike), (value) => {
        const ref = decodeDayRef(value);
        if (ref !== null) {
          expect(Number.isInteger(ref.gameId)).toBe(true);
          expect(Number.isInteger(ref.day)).toBe(true);
        }
      }),
    );
  });

  it("空の値は null", () => {
    expect(decodeDayRef(undefined)).toBeNull();
    expect(decodeDayRef(null)).toBeNull();
    expect(decodeDayRef("")).toBeNull();
  });
});
