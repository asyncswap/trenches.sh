import { anvilAccount, fork, prepareAccounts } from "./anvil";

const source = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const anvil = Bun.spawn(["anvil", "--fork-url", source, "--chain-id", "8453", "--host", "127.0.0.1", "--port", "8545", "--silent"], { stdout: "inherit", stderr: "inherit" });
const stop = () => (anvil.kill(), process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

for (let i = 0; ; i++) {
  if (anvil.exitCode !== null) throw new Error("anvil stopped");
  if (await fork.getChainId().catch(() => 0)) break;
  if (i > 60) throw new Error("anvil did not start");
  await Bun.sleep(500);
}
await prepareAccounts();
console.log(`Base fork at block ${await fork.getBlockNumber()} on http://127.0.0.1:8545`);
console.log(`Web app account: ${anvilAccount(0).address}, 10 test ETH`);
console.log("Run the app on it with: bun run dev:fork");
await anvil.exited;
