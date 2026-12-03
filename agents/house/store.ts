import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readPlan, type Plan } from "../../src/trade/plan";
import type { AgentId } from "./config";

const DIR = process.env.AGENTS_DATA || new URL("./data", import.meta.url).pathname;
const PLANS = `${DIR}/plans.json`;
const LOG = `${DIR}/log.jsonl`;
const KEEP = 1_000;

const readPlans = (): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(PLANS, "utf8"));
  } catch {
    return {};
  }
};

export const planFor = (id: AgentId) => readPlan(readPlans()[id]);

export const savePlan = (id: AgentId, plan: Plan) => {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(PLANS, `${JSON.stringify({ ...readPlans(), [id]: plan }, null, 2)}\n`);
};

export const readLog = () =>
  existsSync(LOG)
    ? readFileSync(LOG, "utf8")
        .split("\n")
        .slice(-KEEP - 1)
        .flatMap(line => {
          try {
            return line ? [JSON.parse(line) as Record<string, unknown>] : [];
          } catch {
            return [];
          }
        })
    : [];

export const trimLog = () => {
  if (existsSync(LOG)) writeFileSync(LOG, readLog().map(e => `${JSON.stringify(e)}\n`).join(""));
};

export const appendLog = (entry: Record<string, unknown>) => {
  mkdirSync(DIR, { recursive: true });
  appendFileSync(LOG, `${JSON.stringify(entry)}\n`);
};
