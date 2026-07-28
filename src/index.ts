import { serve } from "bun";
import index from "./index.html";
import legal from "./legal.html";

const server = serve({
  routes: {
    // Card image, served straight off disk in dev; the build copies it to dist.
    "/og.png": new Response(Bun.file("og.png")),

    // Extensionless legal pages, all served by one document that picks its
    // content from the path.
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
