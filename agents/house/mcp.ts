import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { house } from "./config";

let client: Client | undefined;

const connect = async () => {
  if (client) return client;
  const c = new Client({ name: "trenches-house-agents", version: "0.1.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL("/mcp", house.trenchesUrl)));
  client = c;
  return c;
};

export const tool = async <T = unknown>(name: string, args: Record<string, unknown>): Promise<T> => {
  const c = await connect();
  const res = (await c.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
  const text = res.content.find(p => p.type === "text")?.text ?? "";
  if (res.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text) as T;
};
