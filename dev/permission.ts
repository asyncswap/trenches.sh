import type { BunRequest, Server } from "bun";
import { parseEnv } from "node:util";
import { anvilAccount } from "./anvil";
import { FORK_PERMISSION_FILE, revokeForkPermission, signForkPermission } from "./fork-permission";
import { checkPermission, PERMISSION_FILE, testAgent } from "../agents/house/permission";

const FORK = process.env.BUN_PUBLIC_FORK === "1";
const FILE = FORK ? FORK_PERMISSION_FILE : PERMISSION_FILE;
const agentAddress = async () => FORK ? anvilAccount(2).address : testAgent(parseEnv(await Bun.file("agents/.env").text())).address;
const loopback = (ip?: string) => ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
const local = (req: Request) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(req.url).hostname);
const fail = (e: unknown, status = 400) => Response.json({ error: (e as Error).message }, { status });

export const guard = (handler: (req: Request) => Promise<Response>) => (req: BunRequest, server: Server<unknown>) => {
  if (process.env.NODE_ENV === "production" || !loopback(server.requestIP(req)?.address) || !local(req)) return fail(new Error("not found"), 404);
  return handler(req).catch(e => fail(e));
};

const readSaved = async (agent: Awaited<ReturnType<typeof agentAddress>>) => {
  const file = Bun.file(FILE);
  return (await file.exists()) ? file.json().then(v => checkPermission(v, agent)).catch(() => null) : null;
};

export const permissionRoute = {
  GET: guard(async () => {
    const agent = await agentAddress();
    return Response.json({ agent, saved: await readSaved(agent) });
  }),
  POST: guard(async req => {
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new Error("send JSON");
    const body = await req.json();
    if (FORK) {
      const { eth, days } = body as { eth: string; days: number };
      if (!(Number(eth) > 0 && Number(eth) <= 0.01) || !(Number.isInteger(days) && days >= 1 && days <= 7)) throw new Error("the allowance or the days are out of range");
      return Response.json({ saved: await signForkPermission(eth, days) });
    }
    const saved = checkPermission(body, await agentAddress());
    await Bun.write(FILE, `${JSON.stringify(saved, null, 2)}\n`);
    return Response.json({ saved });
  }),
  DELETE: guard(async () => {
    if (!FORK) throw new Error("revoke it from your own account");
    const saved = await readSaved(await agentAddress());
    if (!saved) throw new Error("nothing to revoke");
    await revokeForkPermission(saved);
    return Response.json({ saved });
  }),
};
