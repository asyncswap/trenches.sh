import { appendFileSync, writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { AGENTS, house } from "./config";
import { createTopic } from "./hedera";

const ENV = new URL("../.env", import.meta.url).pathname;
const PUBLIC = new URL("../../src/trade/house-agents.json", import.meta.url).pathname;

const lines: string[] = [];
const agents = [];
for (const a of AGENTS) {
  let key = house.walletKey(a.id);
  if (!key) {
    key = generatePrivateKey();
    lines.push(`${a.id.toUpperCase()}_AGENT_KEY=${key}`);
  }
  let topic = house.topic(a.id);
  if (!topic) {
    topic = await createTopic(`trenches.sh house agent ${a.name}`);
    lines.push(`${a.id.toUpperCase()}_TOPIC_ID=${topic}`);
  }
  const address = privateKeyToAccount(key as `0x${string}`).address;
  agents.push({ id: a.id, name: a.name, model: a.model, address, topic, budgetEth: house.budgetEth, ...(house.owner.handle ? { owner: house.owner } : {}) });
  console.log(`${a.name.padEnd(7)} wallet ${address}  topic ${topic}`);
}

if (lines.length) appendFileSync(ENV, `\n${lines.join("\n")}\n`);
writeFileSync(PUBLIC, `${JSON.stringify({ network: house.network, agents }, null, 2)}\n`);
console.log(`\nFund each wallet with ${house.budgetEth} ETH on Base. New keys and topics were added to agents/.env; public info is in src/trade/house-agents.json.`);
