import { describe, expect, it } from "vitest";
import { consume, deriveStock, startingSupply } from "../../../src/game/state";

describe("持ち込み物資", () => {
  it.each([
    [1, 2, 2],
    [3, 5, 6],
    [10, 17, 20],
    [20, 33, 40],
    [30, 50, 60],
  ])("n=%i なら食料 %i、水 %i", (n, food, water) => {
    expect(startingSupply(n)).toEqual({ food, water });
  });

  it("n=0 なら何もない", () => {
    expect(startingSupply(0)).toEqual({ food: 0, water: 0 });
  });
});

describe("在庫の導出", () => {
  it("持ち込み物資とアクションの増減を足し、消費を引く", () => {
    const stock = deriveStock(
      3,
      [
        { food: 2, water: 0, wood: 0 },
        { food: 0, water: 3, wood: 0 },
        { food: 0, water: 0, wood: 4 },
      ],
      [3],
    );
    // 食料 5 + 2 - 3、水 6 + 3 - 3、木材 4
    expect(stock).toEqual({ food: 4, water: 6, wood: 4, rafts: 0, woodProgress: 4 });
  });

  it("木材13なら2席と1/6", () => {
    const stock = deriveStock(1, [{ food: 0, water: 0, wood: 13 }], []);
    expect(stock.rafts).toBe(2);
    expect(stock.woodProgress).toBe(1);
  });
});

describe("消費", () => {
  it("生存者1人につき食料1と水1を減らし、木材はそのまま", () => {
    const stock = deriveStock(1, [{ food: 0, water: 0, wood: 6 }], []);
    expect(consume(stock, 1)).toEqual({ food: 1, water: 1, wood: 6, rafts: 1, woodProgress: 0 });
  });
});
