import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TopicId,
  TopicMessageSubmitTransaction,
} from "@hiero-ledger/sdk";
import { config } from "./config";

let client: Client | undefined;

export const operatorId = () => AccountId.fromString(config.operatorId());
export const operatorKey = () => PrivateKey.fromStringECDSA(config.operatorKey());

export const hedera = () => {
  if (!client) {
    client = Client.forName(config.network).setOperator(operatorId(), operatorKey()).setDefaultMaxTransactionFee(new Hbar(20));
  }
  return client;
};

export type LogEntry = {
  agent: "scout" | "trader" | "launcher" | "policy";
  kind: string;
  at: string;
  [key: string]: unknown;
};

export const publish = async (topicId: string, entry: LogEntry) => {
  const response = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(topicId))
    .setMessage(JSON.stringify(entry))
    .execute(hedera());
  const receipt = await response.getReceipt(hedera());
  return receipt.topicSequenceNumber?.toNumber() ?? 0;
};
