import type { BunPlugin } from "bun";

export default {
  name: "markdown-text",
  setup(build) {
    build.onLoad({ filter: /\.md$/ }, async ({ path }) => ({ contents: await Bun.file(path).text(), loader: "text" }));
  },
} satisfies BunPlugin;
