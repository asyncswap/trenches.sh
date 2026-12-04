import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, erc20Abi, formatEther, formatUnits, http, isAddress, keccak256, parseAbi, parseEventLogs, stringToHex, toHex, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { CAN_WRITE, labelOf, resolverAbi, siteCalls } from "../src/trade/ens";

const REGISTRAR = "0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81";
const FACTORY = "0x77510ba162dfea3d8989e3f0928a691b345730d2";
const RESOLVER = "0x565b0f456a04ac9b48758190e90030623cff57c5";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const ALL_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111n;
const YEAR = 365n * 24n * 3600n;
const ENV_FILE = `${import.meta.dir}/.env`;
const LEAST_ETH = 10_000_000_000_000_000n;

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) view returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
]);
const factoryAbi = parseAbi(["function deployProxy(address implementation, uint256 salt, bytes data) returns (address)", "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)"]);

const [label = "", owner = ""] = process.argv.slice(2);
if (label !== labelOf(label) || label.length < 5 || !isAddress(owner)) {
  console.error("Usage: bun run ens:setup <name without .eth, 5 letters or more> <your wallet address>");
  process.exit(1);
}

const before = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
const saved = (name: string) => process.env[name] || before.match(new RegExp(`^${name}=(.+)$`, "m"))?.[1]?.trim();
const makeKey = () => {
  const key = generatePrivateKey();
  appendFileSync(ENV_FILE, `${before && !before.endsWith("\n") ? "\n" : ""}ENS_KEY=${key}\n`, { mode: 0o600 });
  chmodSync(ENV_FILE, 0o600);
  return key;
};

const account = privateKeyToAccount((saved("ENS_KEY") || makeKey()) as Hex);
const transport = http(saved("ETH_RPC_URL") || "https://ethereum-rpc.publicnode.com");
const client = createPublicClient({ chain: mainnet, transport });
const wallet = createWalletClient({ account, chain: mainnet, transport });
const registrar = { address: REGISTRAR, abi: registrarAbi } as const;

const done = async (what: string, hash: Hex) => {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${what} failed: https://etherscan.io/tx/${hash}`);
  console.log(`${what}: https://etherscan.io/tx/${hash}`);
  return receipt;
};

const parent = `${label}.eth`;
if (!(await client.readContract({ ...registrar, functionName: "isAvailable", args: [label] }))) throw new Error(`${parent} is taken. Pick another name`);
const receives = parseAbi(["function onERC1155Received(address operator, address from, uint256 id, uint256 value, bytes data) returns (bytes4)"]);
if (await client.getCode({ address: owner })) {
  const answer = await client.simulateContract({ address: owner, abi: receives, functionName: "onERC1155Received", args: [REGISTRAR, zeroAddress, 1n, 1n, "0x"] }).catch(() => undefined);
  if (answer?.result !== "0xf23a6e61") throw new Error("That wallet cannot receive ENS names. Use another one");
}
const [base, premium] = await client.readContract({ ...registrar, functionName: "getRegisterPrice", args: [label, YEAR, USDC] });
const price = base + premium;
const [eth, usdc] = await Promise.all([client.getBalance({ address: account.address }), client.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [account.address] })]);
if (eth < LEAST_ETH || usdc < price) {
  console.log(`${parent} is free. It costs ${formatUnits(price, 6)} USDC for a year.`);
  console.log(`\nSend these on Ethereum to ${account.address}, then run this again:`);
  if (usdc < price) console.log(`  ${formatUnits(price - usdc, 6)} USDC`);
  if (eth < LEAST_ETH) console.log(`  ${formatEther(LEAST_ETH - eth)} ETH, for fees here and for the names it gives out later`);
  process.exit(0);
}

const salt = BigInt(keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "address" }, { type: "uint256" }], [keccak256(stringToHex(`trenches ${parent}`)), owner, BigInt(Date.now())])));
const init = encodeFunctionData({ abi: resolverAbi, functionName: "initialize", args: [[{ account: owner, roleBitmap: ALL_ROLES }, { account: account.address, roleBitmap: CAN_WRITE }], siteCalls(parent)] });
const deployed = await done("Resolver", await wallet.writeContract({ address: FACTORY, abi: factoryAbi, functionName: "deployProxy", args: [RESOLVER, salt, init] }));
const resolver = parseEventLogs({ abi: factoryAbi, eventName: "ProxyDeployed", logs: deployed.logs })[0]!.args.proxyAddress;

const secret = toHex(crypto.getRandomValues(new Uint8Array(32)));
const commitment = await client.readContract({ ...registrar, functionName: "makeCommitment", args: [label, owner, secret, zeroAddress, resolver, YEAR, zeroHash] });
await done("Step 1 of 2", await wallet.writeContract({ ...registrar, functionName: "commit", args: [commitment] }));
await done("USDC approval", await wallet.writeContract({ address: USDC, abi: erc20Abi, functionName: "approve", args: [REGISTRAR, price] }));
console.log("ENS asks for a wait of one minute.");
const register = { ...registrar, functionName: "register", args: [label, owner, secret, zeroAddress, resolver, YEAR, USDC, zeroHash], account } as const;
for (let i = 0; ; i++) {
  await new Promise(next => setTimeout(next, i ? 10_000 : 65_000));
  const ready = await client.simulateContract(register).then(() => true, e => (i < 12 ? false : Promise.reject(e)));
  if (ready) break;
}
await done("Step 2 of 2", await wallet.writeContract(register));

console.log(`\n${parent} belongs to ${owner as Address}. Put these in the vars of wrangler.jsonc:\n`);
console.log(`"ENS_PARENT": "${parent}", "ENS_RESOLVER": "${resolver}"`);
console.log("\nThen save ENS_KEY from agents/.env as a secret:\n\nbunx wrangler secret put ENS_KEY");
