import { AGENTS } from "../agents/house/config";
import { anvilKey, FORK_RPC } from "./anvil";

const wallets = Object.fromEntries(AGENTS.map((a, i) => [`${a.id.toUpperCase()}_AGENT_KEY`, anvilKey(i + 3)]));
const topics = Object.fromEntries(AGENTS.map(a => [`${a.id.toUpperCase()}_TOPIC_ID`, ""]));
const run = Bun.spawn([process.execPath, "agents/house/run.ts", ...process.argv.slice(2)], {
  env: { ...process.env, ...wallets, ...topics, DRY_RUN: "true", BASE_RPC_URL: FORK_RPC, TRENCHES_URL: "http://localhost:3312" },
  stdio: ["inherit", "inherit", "inherit"],
});
process.on("SIGINT", () => run.kill());
process.on("SIGTERM", () => run.kill());
process.exit(await run.exited);
