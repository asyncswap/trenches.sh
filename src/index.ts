import { serve } from "bun";
import index from "./index.html";
import legal from "./legal.html";
import desk from "./desk.html";
import trade from "./trade.html";
import alt from "./alt.html";
import { FORK_RPC } from "../dev/anvil";
import { agentsRoute } from "../dev/agents";
import { permissionRoute } from "../dev/permission";
import { candles, gecko, uniswap } from "../worker/index";
import { handleRunner, hederaAccountRoute, hederaPoolsRoute } from "../worker/hedera";
import { handleAgentWallet } from "../worker/agent-wallet";
import { handleMcp } from "../worker/mcp";
import { handleAvatar, handleName, issueNames } from "../worker/names";
import { handlePicture } from "../worker/pictures";
import { localDb } from "../worker/sqlite";
import { handleBoard, handleMe, handleTrader, handleUsers, indexTopics } from "../worker/store";

const fork = process.env.BUN_PUBLIC_FORK === "1";
const store = {
  ...process.env,
  DB: localDb(`${import.meta.dir}/../.data/${fork ? "fork" : "dev"}.sqlite`),
  PRIVY_APP_ID: process.env.BUN_PUBLIC_PRIVY_APP_ID,
  HEDERA_AGENT_ID: process.env.HEDERA_AGENT_ID || process.env.HEDERA_OPERATOR_ID || undefined,
  DEV_USER: fork ? "fork" : undefined,
  BASE_RPC_URL: fork ? FORK_RPC : process.env.BASE_RPC_URL,
};
setInterval(() => indexTopics(store).catch(e => console.error("index", (e as Error).message)), 5 * 60_000);
setInterval(() => issueNames(store).catch(e => console.error("names", (e as Error).message)), 60_000);

const server = serve({
  routes: {
    // Card image, served straight off disk in dev; the build copies it to dist.
    "/trenches-og.png": new Response(Bun.file("trenches-og.png")),

    // The config schema, at the URL a fresh config's `$schema` points to.
    "/config.schema.json": new Response(Bun.file("config.schema.json"), {
      headers: { "content-type": "application/json; charset=utf-8" },
    }),

    // The installer the landing page tells people to curl. Text, not HTML —
    // this path gets piped into a shell.
    "/install": new Response(Bun.file("install.sh"), {
      headers: { "content-type": "text/plain; charset=utf-8" },
    }),

    "/wallet.js": async () => new Response((await Bun.build({ entrypoints: [`${import.meta.dir}/../agents/wallet/main.ts`], target: "node" })).outputs[0], { headers: { "content-type": "text/javascript; charset=utf-8" } }),

    // Extensionless legal pages, all served by one document that picks its
    // content from the path.
    // For assistants helping someone install and configure this. Markdown at a
    // conventional path, so it can be fetched without scraping the site.
    "/llms.txt": new Response(Bun.file("llms.txt"), {
      headers: { "content-type": "text/plain; charset=utf-8" },
    }),

    "/desk": desk,
    "/trade": trade,
    "/alt": alt,
    "/alt/*": alt,
    "/api/dev/agents": agentsRoute,
    "/api/dev/permission": permissionRoute,
    "/api/uniswap/*": req => uniswap(req, process.env as never, new URL(req.url).pathname.slice("/api/uniswap".length)),
    "/api/me": req => handleMe(req, store as never, ""),
    "/api/me/*": req => handleMe(req, store as never, new URL(req.url).pathname.slice("/api/me".length)),
    "/api/hedera/pools": () => hederaPoolsRoute(),
    "/api/hedera/account": req => hederaAccountRoute(req, process.env.HEDERA_AGENT_ID || process.env.HEDERA_OPERATOR_ID || undefined),
    "/api/runner/*": req => handleRunner(req, { DB: store.DB as never, RUNNER_TOKEN: process.env.RUNNER_TOKEN }, new URL(req.url).pathname.slice("/api/runner".length)),
    "/api/board": () => handleBoard(store as never),
    "/api/users": () => handleUsers(store as never),
    "/api/picture/:id": req => handlePicture(store as never, req.params.id),
    "/api/trader": req => handleTrader(store as never, new URL(req.url).searchParams.get("key") ?? ""),
    "/api/agent": req => handleAgentWallet(req, store as never, ""),
    "/api/agent/*": req => handleAgentWallet(req, store as never, new URL(req.url).pathname.slice("/api/agent".length)),
    "/api/avatar/:file": req => handleAvatar(store as never, req.params.file),
    "/api/name/:name": req => handleName(store as never, req.params.name),
    "/mcp": req => handleMcp(req, store as never),
    "/mcp/:key": req => handleMcp(req, store as never, req.params.key),
    "/api/candles": req => candles(req, process.env as never),
    "/api/market/*": req => {
      const url = new URL(req.url);
      return gecko(req, process.env as never, url.pathname.slice("/api/market".length), url.search);
    },
    "/config": legal,
    "/support": legal,
    "/terms": legal,
    "/privacy": legal,
    "/license": legal,

    // Serve index.html for all unmatched routes.
    "/*": index,

    "/api/hello": {
      async GET(req) {
        return Response.json({
          message: "Hello, world!",
          method: "GET",
        });
      },
      async PUT(req) {
        return Response.json({
          message: "Hello, world!",
          method: "PUT",
        });
      },
    },

    "/api/hello/:name": async req => {
      const name = req.params.name;
      return Response.json({
        message: `Hello, ${name}!`,
      });
    },
  },

  development: process.env.NODE_ENV !== "production" && {
    // Enable browser hot reloading in development
    hmr: true,

    // Echo console logs from the browser to the server
    console: true,
  },
});

console.log(`🚀 Server running at ${server.url}`);
