import { describe, expect, it } from "vitest";
import {
  currentStock,
  eligibleVoters,
  isSickOn,
  morningStock,
  stockAfterConsumption,
  stockBeforeConsumption,
  survivorsOnDay,
  validVotes,
  type PlayerFacts,
} from "../../../src/game/records";

function player(userId: string, partial: Partial<PlayerFacts> = {}): PlayerFacts {
  return { userId, joinedDay: 1, status: "alive", eliminatedDay: null, sickDay: null, ...partial };
}

const ids = (players: readonly PlayerFacts[]) => players.map((p) => p.userId);

describe("その日の生存者", () => {
  const players = [
    player("A"),
    player("B", { status: "eliminated", eliminatedDay: 1 }),
    player("C", { status: "eliminated", eliminatedDay: 2 }),
    player("D", { status: "escaped" }),
    player("E", { joinedDay: 3 }),
  ];

  it("前の日までに脱落した人と、まだ参加していない人を除く", () => {
    expect(ids(survivorsOnDay(players, 2))).toEqual(["A", "C", "D"]);
  });

  it("その日に脱落した人と、脱出した人は、その日の生存者に含める", () => {
    expect(ids(survivorsOnDay(players, 1))).toEqual(["A", "B", "C", "D"]);
  });

  it("参加した日から生存者に数える", () => {
    expect(ids(survivorsOnDay(players, 3))).toEqual(["A", "D", "E"]);
  });
});

describe("病気", () => {
  it("前の日に咬まれた人だけが、その日は行動できない", () => {
    expect(isSickOn(player("A", { sickDay: 2 }), 3)).toBe(true);
    expect(isSickOn(player("A", { sickDay: 3 }), 3)).toBe(false);
    expect(isSickOn(player("A", { sickDay: 1 }), 3)).toBe(false);
    expect(isSickOn(player("A"), 3)).toBe(false);
  });
});

describe("投票できる人", () => {
  it("その日に咬まれた人は投票できず、前の日に咬まれた人は投票できる", () => {
    const players = [player("A", { sickDay: 3 }), player("B", { sickDay: 2 }), player("C")];
    expect(ids(eligibleVoters(players, 3))).toEqual(["B", "C"]);
  });

  it("前の日までに脱落した人は投票できない", () => {
    const players = [player("A", { status: "eliminated", eliminatedDay: 1 }), player("B")];
    expect(ids(eligibleVoters(players, 2))).toEqual(["B"]);
  });
});

describe("数える票", () => {
  const players = [
    player("A"),
    player("B"),
    player("C", { sickDay: 2 }),
    player("D", { status: "eliminated", eliminatedDay: 1 }),
  ];

  it("投票できる人から、その日の生存者のうち自分以外への票だけを数える", () => {
    const votes = [
      { voterId: "A", targetId: "B" },
      { voterId: "B", targetId: "B" }, // 自分への票
      { voterId: "C", targetId: "A" }, // その日に咬まれた人の票
      { voterId: "D", targetId: "A" }, // 前の日に脱落した人の票
      { voterId: "B", targetId: "D" }, // 前の日に脱落した人への票
      { voterId: "B", targetId: "C" },
    ];
    expect(validVotes(players, 2, votes)).toEqual([
      { voter: "A", target: "B" },
      { voter: "B", target: "C" },
    ]);
  });
});

describe("ある時点の在庫", () => {
  // 1日目: A が参加して食料+2、生存者1人で消費。2日目: B が参加して水+3、生存者2人で消費。
  const records = {
    players: [{ joinedDay: 1 }, { joinedDay: 2 }],
    actions: [
      { day: 1, foodDelta: 2, waterDelta: 0, woodDelta: 0 },
      { day: 2, foodDelta: 0, waterDelta: 3, woodDelta: 1 },
    ],
    consumptions: [
      { day: 1, survivors: 1 },
      { day: 2, survivors: 2 },
    ],
  };
  const stock = (food: number, water: number) => expect.objectContaining({ food, water });

  it("朝の在庫は、前の日までの登録、アクション、消費から求める", () => {
    // 1人分の持ち込み（食料2、水2）+ 食料2 - 消費1
    expect(morningStock(records, 2)).toEqual(stock(3, 1));
  });

  it("消費前の在庫は、その日の登録とアクションを含み、その日の消費を含まない", () => {
    // 2人分の持ち込み（食料3、水4）+ 食料2、水3 - 1日目の消費1
    expect(stockBeforeConsumption(records, 2)).toEqual(stock(4, 6));
  });

  it("消費後の在庫と今の在庫は、その日の消費まで含む", () => {
    expect(stockAfterConsumption(records, 2)).toEqual(stock(2, 4));
    expect(currentStock(records)).toEqual(stock(2, 4));
  });
});
