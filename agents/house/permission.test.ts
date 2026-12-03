import { expect, test } from "bun:test";
import { checkPermission, NATIVE_TOKEN, type SignedPermission } from "./permission";

const agent = "0x1111111111111111111111111111111111111111";
const valid: SignedPermission = {
  chainId: 8453,
  signature: `0x${"ab".repeat(65)}`,
  permission: { account: "0x2222222222222222222222222222222222222222", spender: agent, token: NATIVE_TOKEN, allowance: "1000", period: 86400, start: 1, end: 2, salt: "0x1", extraData: "0x" },
};
const bad = (p: Partial<SignedPermission["permission"]>) => ({ ...valid, permission: { ...valid.permission, ...p } });

test("accepts a signed ETH permission for this agent", () => {
  expect(checkPermission(valid, agent)).toEqual(valid);
});

test("rejects anything else", () => {
  const cases: [unknown, RegExp][] = [
    [null, /not a signed/],
    [{ ...valid, signature: "0x" }, /signature/],
    [{ ...valid, chainId: 1 }, /not for Base/],
    [bad({ account: "0x1" }), /bad address/],
    [bad({ spender: valid.permission.account }), /the agent is/],
    [bad({ token: valid.permission.account }), /not for ETH/],
    [bad({ allowance: "0" }), /more than 0/],
    [bad({ end: 1 }), /bad dates/],
  ];
  for (const [value, error] of cases) expect(() => checkPermission(value, agent)).toThrow(error);
});
