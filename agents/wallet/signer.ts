import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Address, Hex, TransactionSerializable } from "viem";
import { toAccount } from "viem/accounts";

export const signerPath = () => process.env.TRENCHES_SIGNER || join(homedir(), ".trenches", "bin", "trenches-signer");
export const hasSigner = () => existsSync(signerPath());

type Answer = { id: number; error?: string; signature?: Hex; raw?: Hex; address?: Address };

const text = (v: bigint | number | undefined) => (v === undefined ? undefined : v.toString());

export const signerAccount = (address: Address, walletFile: string) => {
  const waiting = new Map<number, { done: (a: Answer) => void; fail: (e: Error) => void }>();
  let next = 0;
  let child: ChildProcessWithoutNullStreams | undefined = spawn(signerPath(), [], { env: { ...process.env, TRENCHES_WALLET_FILE: walletFile }, stdio: ["pipe", "pipe", "pipe"] });
  let said = "";
  let rest = "";
  child.stderr.on("data", d => (said += d));
  child.stdout.on("data", d => {
    const lines = (rest + d).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const a = JSON.parse(line) as Answer;
      const w = waiting.get(a.id);
      waiting.delete(a.id);
      if (a.error) w?.fail(new Error(`The signer refused: ${a.error}`));
      else w?.done(a);
    }
  });
  child.on("exit", () => {
    child = undefined;
    for (const w of waiting.values()) w.fail(new Error(said.trim() || "The signer stopped. Start your agent again"));
    waiting.clear();
  });
  const ask = (req: Record<string, unknown>) =>
    new Promise<Answer>((done, fail) => {
      if (!child) return fail(new Error(said.trim() || "The signer stopped. Start your agent again"));
      const id = ++next;
      waiting.set(id, { done, fail });
      child.stdin.write(`${JSON.stringify({ ...req, id })}\n`);
    });
  return toAccount({
    address,
    signMessage: async ({ message }) => {
      if (typeof message !== "string") throw new Error("The signer only signs text");
      return (await ask({ op: "message", text: message })).signature!;
    },
    signTypedData: async typed => {
      const t = typed as { primaryType?: string; domain?: { name?: string }; message?: { node?: Hex; accountChainId?: bigint; expiresAt?: bigint } };
      if (t.primaryType !== "Consent" || t.domain?.name !== "ENS Name Owned Accounts") throw new Error("The signer only signs the ENS name consent");
      return (await ask({ op: "consent", node: t.message?.node, accountChainId: text(t.message?.accountChainId), expiresAt: text(t.message?.expiresAt) })).signature!;
    },
    signTransaction: async (tx: TransactionSerializable) => {
      if (tx.type !== "eip1559" && tx.type !== "legacy") throw new Error(`The signer does not sign ${tx.type} transactions`);
      const fees = tx.type === "eip1559" ? { maxFeePerGas: text(tx.maxFeePerGas), maxPriorityFeePerGas: text(tx.maxPriorityFeePerGas) } : { gasPrice: text(tx.gasPrice) };
      return (await ask({ op: "tx", type: tx.type, chainId: tx.chainId, nonce: tx.nonce, gas: text(tx.gas), to: tx.to, value: text(tx.value), data: tx.data ?? "0x", ...fees })).raw!;
    },
  });
};
