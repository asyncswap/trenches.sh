import { serve } from "bun";
import index from "./index.html";
import legal from "./legal.html";
import desk from "./desk.html";
import trade from "./trade.html";
import { gecko, uniswap } from "../worker/index";
import { handleMcp } from "../worker/mcp";

const server = serve({
  routes: {
    // Card image, served straight off disk in dev; the build copies it to dist.
    "/og.png": new Response(Bun.file("og.png")),

    // The config schema, at the URL a fresh config's `$schema` points to.
    "/config.schema.json": new Response(Bun.file("config.schema.json"), {
      headers: { "content-type": "application/json; charset=utf-8" },
    }),

    // The installer the landing page tells people to curl. Text, not HTML —
    // this path gets piped into a shell.
    "/install": new Response(Bun.file("install.sh"), {
      headers: { "content-type": "text/plain; charset=utf-8" },
    }),

    // Extensionless legal pages, all served by one document that picks its
    // content from the path.
    // For assistants helping someone install and configure this. Markdown at a
    // conventional path, so it can be fetched without scraping the site.
    "/llms.txt": new Response(Bun.file("llms.txt"), {
      headers: { "content-type": "text/plain; charset=utf-8" },
    }),

    "/desk": desk,
    "/trade": trade,
    "/api/dev/permission": {
      async POST(req) {
        await Bun.write("agents/house/permission.json", await req.text());
        return Response.json({ saved: "agents/house/permission.json" });
      },
    },
    "/api/uniswap/*": req => uniswap(req, process.env as never, new URL(req.url).pathname.slice("/api/uniswap".length)),
    "/mcp": req => handleMcp(req, process.env as never),
    "/api/market/*": req => {
      const url = new URL(req.url);
      return gecko(req, url.pathname.slice("/api/market".length), url.search);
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
