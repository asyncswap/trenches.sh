export const VIEW_URI = "ui://trenches/view";
export const VIEW_MIME = "text/html;profile=mcp-app";

export const VIEW_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>trenches</title>
<style>
:root { color-scheme: light; --brand: oklch(0.55 0.13 65); --good: oklch(0.52 0.15 145); --bad: oklch(0.55 0.19 25); --bg: oklch(1 0 0); --fg: oklch(0.145 0 0); --muted: oklch(0.52 0 0); --sky: oklch(0.55 0.14 240); }
:root[data-theme="dark"] { color-scheme: dark; --brand: oklch(0.82 0.13 75); --good: oklch(0.83 0.17 145); --bad: oklch(0.72 0.16 20); --bg: oklch(0.17 0.012 255); --fg: oklch(0.985 0 0); --muted: oklch(0.708 0 0); --sky: oklch(0.75 0.13 235); }
* { box-sizing: border-box; margin: 0; }
[hidden] { display: none !important; }
body { background: var(--bg); color: var(--fg); font: 13px/1.6 "Berkeley Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }
main { border: 1px solid color-mix(in oklch, var(--brand) 60%, transparent); padding: 14px 16px; display: grid; gap: 12px; }
header, .row { display: flex; flex-wrap: wrap; gap: 2px 16px; align-items: baseline; }
h1 { font: inherit; color: var(--brand); min-width: 0; overflow: hidden; white-space: nowrap; max-width: 100%; }
.end { margin-left: auto; }
.muted { color: var(--muted); } .good { color: var(--good); } .bad { color: var(--bad); }
button { font: inherit; color: var(--muted); background: none; border: 0; padding: 4px 0; cursor: pointer; }
button:hover, button[aria-pressed="true"] { color: var(--fg); }
button[aria-pressed="true"] { text-decoration: underline; text-underline-offset: 4px; }
button:focus-visible { outline: 1px solid var(--brand); outline-offset: 3px; }
button:disabled { opacity: .5; cursor: default; }
button.link { color: var(--sky); }
button.main { color: var(--bg); background: var(--brand); padding: 6px 14px; }
button.main:hover { color: var(--bg); opacity: .9; }
#plot { position: relative; height: 170px; margin: 14px 0; touch-action: pan-y; }
#plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#plot path { fill: none; vector-effect: non-scaling-stroke; }
.mark { position: absolute; transform: translate(-50%, 4px); font-size: 11px; line-height: 1; }
.mark.bad { transform: translate(-50%, -16px); }
#cursor { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--muted); opacity: .6; }
dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 2px 16px; }
dt { color: var(--muted); } dd { overflow: hidden; white-space: nowrap; mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent); }
#reason { max-width: 72ch; overflow-wrap: anywhere; }
</style>
</head>
<body>
<main>
  <p id="wait" class="muted" role="status">reading Base</p>
  <section id="trade" hidden style="display:grid;gap:12px">
    <header><h1 id="t-title"></h1><span class="end muted" id="t-age"></span></header>
    <p id="reason"></p>
    <dl id="t-facts"></dl>
    <p id="t-warn" class="bad" hidden></p>
    <div class="row"><button class="main" id="approve">Review and approve</button><span class="muted">Nothing trades until you approve it on trenches.</span></div>
  </section>
  <section id="chart" hidden style="display:grid;gap:12px">
    <header><h1 id="c-pair"></h1><span id="c-price"></span><span id="c-change"></span><span class="end muted" id="c-time"></span></header>
    <div class="row" id="sizes" role="group" aria-label="Candle size"></div>
    <div id="plot"></div>
    <div class="row" id="legend"></div>
    <div class="row" id="strategies" role="group" aria-label="Strategy"></div>
    <p id="c-read" class="muted"></p>
    <div class="row"><button id="refresh">refresh</button><button class="link" id="open">open on trenches</button><span id="c-note" class="muted" role="status"></span></div>
  </section>
</main>
<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var SIZES = { "5s": ["second", 5], "15s": ["second", 15], "30s": ["second", 30], "1m": ["minute", 1], "5m": ["minute", 5], "15m": ["minute", 15] };
  var COLORS = ["var(--brand)", "var(--sky)"];
  var NS = "http://www.w3.org/2000/svg";
  var id = 0, waiting = {}, host = {}, input = {}, data, trade, picked, busy = false;

  var post = function (message) { window.parent.postMessage(Object.assign({ jsonrpc: "2.0" }, message), "*"); };
  var ask = function (method, params) {
    return new Promise(function (resolve, reject) {
      var n = ++id;
      waiting[n] = { resolve: resolve, reject: reject };
      post({ id: n, method: method, params: params });
    });
  };
  var el = function (tag, text, cls) {
    var node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  var usd = function (n) {
    if (!n) return "$0";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + (n >= 1 ? n.toFixed(2) : Number(n.toPrecision(4)));
  };
  var problem = function (text) { return /429$/.test(text || "") ? "Market data is busy. Try again in a minute." : (text || "Base did not answer.").slice(0, 160); };
  var pct = function (n) { return (n > 0 ? "+" : "") + n.toFixed(1) + "%"; };
  var open = function (url) {
    ask("ui/open-link", { url: url }).catch(function () { window.open(url, "_blank", "noopener"); });
  };

  var theme = function (context) {
    if (context && context.theme) document.documentElement.dataset.theme = context.theme;
  };

  var show = function (i) {
    var n = data.closes.length;
    var at = i === undefined ? n - 1 : i;
    var change = (data.closes[at] / data.closes[0] - 1) * 100;
    $("c-price").textContent = usd(data.closes[at]);
    $("c-change").textContent = pct(change);
    $("c-change").className = change < 0 ? "bad" : "good";
    $("c-time").textContent = new Date(data.times[at] * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: data.size.slice(-1) === "s" ? "2-digit" : undefined });
    var cursor = $("cursor");
    if (cursor) { cursor.hidden = i === undefined; cursor.style.left = (at / (n - 1)) * 100 + "%"; }
  };

  var draw = function () {
    var s = data.strategies.filter(function (x) { return x.name === picked; })[0];
    var n = data.closes.length;
    var lines = s ? s.lines : [];
    var all = data.closes.concat.apply(data.closes, lines.map(function (l) { return l.values; })).filter(function (v) { return v !== null; });
    var min = Math.min.apply(null, all), max = Math.max.apply(null, all);
    var y = function (v) { return max === min ? 50 : 100 - ((v - min) / (max - min)) * 100; };
    var path = function (values, color, width) {
      var p = document.createElementNS(NS, "path"), d = "", pen = "M";
      values.forEach(function (v, i) {
        if (v === null) { pen = "M"; return; }
        d += pen + ((i / (n - 1)) * 1000).toFixed(1) + "," + y(v).toFixed(2);
        pen = "L";
      });
      p.setAttribute("d", d);
      p.setAttribute("stroke", color);
      p.setAttribute("stroke-width", width);
      return p;
    };
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 1000 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", data.pair + " price" + (s ? " with " + s.name + ", its test buys and test sells" : ""));
    svg.append(path(data.closes, "var(--muted)", "1.25"));
    lines.forEach(function (l, i) { svg.append(path(l.values, COLORS[i], "1.5")); });
    var mark = function (buy) {
      return function (i) {
        var m = el("span", buy ? "▲" : "▼", "mark " + (buy ? "good" : "bad"));
        m.style.left = (i / (n - 1)) * 100 + "%";
        m.style.top = y(data.closes[i]) + "%";
        return m;
      };
    };
    var cursor = el("div");
    cursor.id = "cursor";
    cursor.hidden = true;
    $("plot").replaceChildren.apply($("plot"), [svg].concat(s ? s.entries.map(mark(true)).concat(s.exits.map(mark(false))) : [], [cursor]));

    $("c-pair").textContent = data.pair;
    var legend = [el("span", "price", "muted")];
    lines.forEach(function (l, i) { var k = el("span", l.name); k.style.color = COLORS[i]; legend.push(k); });
    if (s) legend.push(el("span", "▲ test buy", "good"), el("span", "▼ test sell", "bad"));
    $("legend").replaceChildren.apply($("legend"), legend);

    $("strategies").replaceChildren.apply($("strategies"), data.strategies.map(function (x) {
      var b = el("button", x.name);
      b.setAttribute("aria-pressed", String(x.name === picked));
      b.onclick = function () { picked = x.name; draw(); };
      return b;
    }));
    $("sizes").hidden = !host.serverTools;
    $("refresh").hidden = !host.serverTools;
    $("sizes").replaceChildren.apply($("sizes"), Object.keys(SIZES).map(function (size) {
      var b = el("button", size);
      b.setAttribute("aria-pressed", String(size === data.size));
      b.disabled = busy;
      b.onclick = function () { load(size); };
      return b;
    }));
    $("c-read").textContent = s
      ? s.rule + " It is " + (s.inNow ? "in" : "out") + " now. Tested on these candles it made " + pct(s.returnPct) + " after fees, and holding made " + pct(data.holdPct) + "."
      : "There are not enough candles here to test the strategies.";
    show();
  };

  var load = function (size) {
    if (busy) return;
    busy = true;
    $("c-note").textContent = "reading Base";
    $("refresh").disabled = true;
    draw();
    var args = SIZES[size] || (/h$/.test(size) ? ["hour", parseInt(size, 10)] : ["day", 1]);
    ask("tools/call", { name: "pool_candles", arguments: { pool: data.pool, timeframe: args[0], aggregate: args[1] } })
      .then(function (r) {
        if (r.isError) throw new Error(r.content && r.content[0] ? r.content[0].text : "");
        busy = false;
        $("c-note").textContent = "";
        receive(r);
      })
      .catch(function (e) {
        busy = false;
        $("c-note").textContent = problem(e && e.message);
        draw();
      })
      .then(function () { $("refresh").disabled = false; });
  };

  var age = function () {
    var minutes = Math.floor((Date.now() - trade.at) / 60000);
    $("t-age").textContent = minutes < 1 ? "just now" : minutes < 60 ? minutes + "m ago" : Math.floor(minutes / 60) + "h ago";
    if (minutes >= 10) { $("t-age").textContent += ", old price"; $("t-age").className = "end bad"; }
  };

  var card = function () {
    $("t-title").textContent = trade.title;
    $("t-title").className = trade.side === "buy" ? "good" : "bad";
    $("reason").textContent = trade.reason;
    var facts = [];
    trade.facts.forEach(function (f) { facts.push(el("dt", f[0]), el("dd", typeof f[1] === "number" ? usd(f[1]) : f[1])); });
    $("t-facts").replaceChildren.apply($("t-facts"), facts);
    $("t-warn").hidden = !trade.warning;
    $("t-warn").textContent = trade.warning || "";
    age();
    setInterval(age, 30000);
  };

  var plain = function (result) {
    var body, out = {};
    try { body = JSON.parse(result.content[0].text); } catch (e) { return out; }
    if (body.link && body.trade) {
      out["trenches/trade"] = { side: input.side, title: body.trade, reason: input.reason || "", link: body.link, at: Number(new URLSearchParams(new URL(body.link).hash.slice(1)).get("at")), facts: [["price", body.pool.priceUsd], ["liquidity", body.pool.liquidityUsd], ["market cap", body.pool.marketCapUsd], ["token", body.pool.token]], warning: body.warning };
    } else if (body.candles && input.pool) {
      out["trenches/chart"] = { pool: input.pool, pair: "price", size: (input.aggregate || 5) + (input.timeframe || "minute").charAt(0), link: "https://trenches.sh/trade?pool=" + input.pool, times: body.candles.map(function (c) { return c.t; }), closes: body.candles.map(function (c) { return c.c; }), strategies: [] };
    }
    return out;
  };

  var receive = function (result) {
    var meta = (result && result._meta) || {};
    if (!meta["trenches/chart"] && !meta["trenches/trade"]) meta = plain(result);
    if (meta["trenches/chart"] && meta["trenches/chart"].closes.length > 1) {
      data = meta["trenches/chart"];
      if (!data.strategies.some(function (s) { return s.name === picked; })) {
        var best = data.strategies.slice().sort(function (a, b) { return (b.entries.length > 0) - (a.entries.length > 0) || b.returnPct - a.returnPct; })[0];
        picked = meta["trenches/strategy"] || (best && best.name);
      }
      $("wait").hidden = true;
      $("chart").hidden = false;
      draw();
    } else if (meta["trenches/trade"]) {
      trade = meta["trenches/trade"];
      $("wait").hidden = true;
      $("trade").hidden = false;
      card();
    } else if (!data && !trade) {
      $("wait").textContent = result && result.isError && result.content && result.content[0] ? problem(result.content[0].text) : "There is nothing to draw here.";
    }
  };

  var point = function (e) {
    var box = $("plot").getBoundingClientRect();
    show(Math.max(0, Math.min(data.closes.length - 1, Math.round(((e.clientX - box.left) / box.width) * (data.closes.length - 1)))));
  };
  $("plot").addEventListener("pointermove", point);
  $("plot").addEventListener("pointerdown", point);
  $("plot").addEventListener("pointerleave", function () { show(); });
  $("refresh").onclick = function () { load(data.size); };
  $("open").onclick = function () { open(data.link); };
  $("approve").onclick = function () { open(trade.link); };

  window.addEventListener("message", function (e) {
    var m = e.data;
    if (e.source !== window.parent || !m || m.jsonrpc !== "2.0") return;
    if (m.method === undefined) {
      var w = waiting[m.id];
      if (!w) return;
      delete waiting[m.id];
      if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
    } else if (m.method === "ui/notifications/tool-result") receive(m.params);
    else if (m.method === "ui/notifications/tool-input") input = (m.params && m.params.arguments) || {};
    else if (m.method === "ui/notifications/tool-cancelled") $("wait").textContent = "This was stopped.";
    else if (m.method === "ui/notifications/host-context-changed") theme(m.params);
    else if (m.method === "ping" || m.method === "ui/resource-teardown") post({ id: m.id, result: {} });
    else if (m.id !== undefined) post({ id: m.id, error: { code: -32601, message: "Method not found" } });
  });

  theme({ theme: window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" });
  ask("ui/initialize", { appInfo: { name: "trenches", version: "0.1.0" }, appCapabilities: { availableDisplayModes: ["inline"] }, protocolVersion: "2026-01-26" }).then(function (r) {
    host = r.hostCapabilities || {};
    theme(r.hostContext);
    post({ method: "ui/notifications/initialized", params: {} });
    var last = 0;
    new ResizeObserver(function () {
      var height = Math.ceil(document.querySelector("main").getBoundingClientRect().height);
      if (height !== last) { last = height; post({ method: "ui/notifications/size-changed", params: { width: document.documentElement.clientWidth, height: height } }); }
    }).observe(document.querySelector("main"));
  });
})();
</script>
</body>
</html>`;
