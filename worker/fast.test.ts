import { expect, test } from "bun:test";
import { regroup } from "./fast";

test("second candles regroup into larger ones, oldest first", () => {
  const rows = [12, 11, 10, 9, 5, 4].map(t => [t, t, t + 1, t - 1, t, 1]);
  expect(regroup(rows, 5, 10)).toEqual([
    { t: 0, o: 4, h: 5, l: 3, c: 4, v: 1 },
    { t: 5, o: 5, h: 10, l: 4, c: 9, v: 2 },
    { t: 10, o: 10, h: 13, l: 9, c: 12, v: 3 },
  ]);
  expect(regroup(rows, 5, 2).map(c => c.t)).toEqual([5, 10]);
});
