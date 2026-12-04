import {
  AccountAllowanceApproveTransaction,
  ContractId,
  TokenAssociateTransaction,
  TokenId,
  TopicCreateTransaction,
} from "@hiero-ledger/sdk";
import { saucerswap } from "./config";
import { hedera, operatorId, operatorKey } from "./hedera";
import { loadUniverse } from "./market";

const client = hedera();

const createTopic = async (memo: string) => {
  const response = await new TopicCreateTransaction()
    .setTopicMemo(memo)
    .setAdminKey(operatorKey().publicKey)
    .setSubmitKey(operatorKey().publicKey)
    .execute(client);
  const { topicId } = await response.getReceipt(client);
  return topicId!.toString();
};

const signals = process.env.SIGNALS_TOPIC_ID || (await createTopic("trenches.sh signals"));
console.log(`SIGNALS_TOPIC_ID=${signals}`);
const decisions = process.env.DECISIONS_TOPIC_ID || (await createTopic("trenches.sh agent decisions"));
console.log(`DECISIONS_TOPIC_ID=${decisions}`);

const universe = await loadUniverse();
const tokens = universe.map(t => TokenId.fromString(t.id));

try {
  await (await new TokenAssociateTransaction().setAccountId(operatorId()).setTokenIds(tokens).execute(client)).getReceipt(client);
} catch (error) {
  console.warn(`association: ${(error as Error).message}`);
}

const approve = new AccountAllowanceApproveTransaction();
for (const token of tokens) {
  approve.approveTokenAllowance(token, operatorId(), ContractId.fromString(saucerswap.router), 1_000_000_000_000_000);
}
await (await approve.execute(client)).getReceipt(client);

console.log(`tokens ready: ${universe.map(t => t.symbol).join(", ")}`);
