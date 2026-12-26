/** 乱数の出どころ。ゲームの乱数はすべてこれを通し、テストでは値を固定できるようにする。 */
export interface Rng {
  /** 0 以上 maxExclusive 未満の整数を返す。 */
  int(maxExclusive: number): number;
}

/** 本番用の Rng。crypto.getRandomValues を使い、剰余の偏りを避けるため範囲外の値は引き直す。 */
export const cryptoRng: Rng = {
  int(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new RangeError(`maxExclusive は正の整数にしてください: ${maxExclusive}`);
    }
    const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    for (;;) {
      crypto.getRandomValues(buf);
      const value = buf[0]!;
      if (value < limit) return value % maxExclusive;
    }
  },
};
