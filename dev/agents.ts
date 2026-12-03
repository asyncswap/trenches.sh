import { parseEnv } from "node:util";
import { AGENTS, type AgentId } from "../agents/house/config";
import { planFor, readLog, savePlan } from "../agents/house/store";
import { readPlan } from "../src/trade/plan";
import { guard } from "./permission";

const KEYS = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", xai: "XAI_API_KEY" };

const list = async () => {
  const file = Bun.file("agents/.env");
  const env = (await file.exists()) ? parseEnv(await file.text()) : {};
  const log = readLog();
  return AGENTS.map(a => ({
    id: a.id,
    name: a.name,
    model: a.model,
    needs: env[KEYS[a.provider]] ? null : KEYS[a.provider],
    plan: planFor(a.id),
    entries: log.filter(e => e.agent === a.id).slice(-200),
  }));
};

export const agentsRoute = {
  GET: guard(async () => Response.json(await list())),
  POST: guard(async req => {
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new Error("send JSON");
    const { id, plan } = (await req.json()) as { id: AgentId; plan: unknown };
    if (!AGENTS.some(a => a.id === id)) throw new Error("no agent by that name");
    savePlan(id, readPlan(plan));
    return Response.json(await list());
  }),
};
