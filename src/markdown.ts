/**
 * A small Markdown renderer for the legal pages.
 *
 * Deliberately not a dependency: these documents are ours, they use a handful
 * of constructs, and the alternative is shipping a general parser (and its
 * sanitiser question) to render three static pages.
 *
 * Everything is escaped first and markup re-introduced afterwards, so a stray
 * `<` in a licence never becomes a tag.
 */

const escapeHtml = (t: string) =>
  t
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Inline markup: code, bold, italic, links. */
function inline(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code class="md-code">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(?<![*\w])\*([^*]+)\*(?!\w)/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
    // Sibling .md links point at the sibling page.
    const to = href.endsWith(".md") ? `/${href.replace(/^.*\//, "").replace(/\.md$/, "")}` : href;
    const external = /^https?:/.test(to);
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a class="md-link" href="${to}"${attrs}>${label}</a>`;
  });
  return out;
}

export function renderMarkdown(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let i = 0;
  let inList = false;
  let inCode = false;

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  while (i < lines.length) {
    const line = lines[i]!;

    if (line.startsWith("```")) {
      closeList();
      out.push(inCode ? "</code></pre>" : '<pre class="md-pre"><code>');
      inCode = !inCode;
      i++;
      continue;
    }
    if (inCode) {
      out.push(escapeHtml(line));
      i++;
      continue;
    }

    if (!line.trim()) {
      closeList();
      i++;
      continue;
    }

    if (/^-{3,}$/.test(line.trim())) {
      closeList();
      out.push('<hr class="md-hr">');
      i++;
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1]!.length;
      out.push(`<h${level} class="md-h${level}">${inline(heading[2]!)}</h${level}>`);
      i++;
      continue;
    }

    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!inList) {
        out.push('<ul class="md-ul">');
        inList = true;
      }
      const item = [bullet[1]!];
      i++;
      while (i < lines.length && /^\s+\S/.test(lines[i]!) && !/^\s*([-*]\s|```)/.test(lines[i]!)) {
        item.push(lines[i]!.trim());
        i++;
      }
      out.push(`<li>${inline(item.join(" "))}</li>`);
      continue;
    }

    // Paragraph: join continuation lines so hard-wrapped prose reflows.
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|\s*[-*]\s|```)/.test(lines[i]!)) {
      para.push(lines[i]!.trim());
      i++;
    }
    closeList();
    out.push(`<p class="md-p">${inline(para.join(" "))}</p>`);
  }

  closeList();
  if (inCode) out.push("</code></pre>");
  return out.join("\n").replaceAll('<pre class="md-pre"><code>\n', '<pre class="md-pre"><code>').replaceAll("\n</code></pre>", "</code></pre>");
}
