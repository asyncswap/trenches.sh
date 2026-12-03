import { TopicCreateTransaction, TopicId, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { hedera, operatorKey } from "../hedera";

export const createTopic = async (memo: string) => {
  const response = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(operatorKey().publicKey).execute(hedera());
  const { topicId } = await response.getReceipt(hedera());
  return topicId!.toString();
};

export type Entry = { kind: "decision" | "trade" | "mark" | "error"; at: string; agent: string; [key: string]: unknown };

export const record = async (topicId: string, entry: Entry) => {
  const response = await new TopicMessageSubmitTransaction().setTopicId(TopicId.fromString(topicId)).setMessage(JSON.stringify(entry)).execute(hedera());
  const receipt = await response.getReceipt(hedera());
  return receipt.topicSequenceNumber?.toNumber() ?? 0;
};
