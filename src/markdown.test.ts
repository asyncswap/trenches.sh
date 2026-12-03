import { expect, test } from "bun:test";
import { renderMarkdown } from "./markdown";

test("a bullet keeps its wrapped lines", () => {
  expect(renderMarkdown("- one\n  more\n- two\n\nafter")).toBe('<ul class="md-ul">\n<li>one more</li>\n<li>two</li>\n</ul>\n<p class="md-p">after</p>');
});

test("a code block starts and ends on its own text", () => {
  expect(renderMarkdown("```\na\n\nb\n```")).toBe('<pre class="md-pre"><code>a\n\nb</code></pre>');
});
