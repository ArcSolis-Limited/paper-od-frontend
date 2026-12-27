"use strict";
const { createElement: h, useCallback, useEffect, useRef, useState } = React;
const { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button, Input,
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Field, Label, Item, Pagination, NavigationMenu, Menubar, Drawer,
  MessageScroller, Message, Bubble, PromptInput, Toast, Spinner, Marker, Direction, ThemeSwitcher, Status } = deskUI;
const API_ORIGIN = window.overnightDeskConfig.apiOrigin;
let sessionAuthorization;
const SESSION_AUTHORIZATION_KEY = "overnight-desk-session-authorization";
function readSessionAuthorization() {
  try { return sessionStorage.getItem(SESSION_AUTHORIZATION_KEY); }
  catch { return null; }
}
function persistSessionAuthorization(value) {
  try {
    if (value) sessionStorage.setItem(SESSION_AUTHORIZATION_KEY, value);
    else sessionStorage.removeItem(SESSION_AUTHORIZATION_KEY);
  } catch { /* Private mode or storage disabled. */ }
}
function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers);
  headers.set("Authorization", sessionAuthorization);
  return fetch(API_ORIGIN + path, { ...options, headers, credentials: "omit", redirect: "error" });
}

const money = (x) => x == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(x));
const time = (seconds) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(seconds * 1000);
const change = (x) => x == null ? "—" : (x > 0 ? "+" : "") + Number(x).toFixed(2) + "%";
const age = (x) => x == null || x < 0 ? "—" : x < 60 ? x + "s" : x < 3600 ? Math.floor(x / 60) + "m" : Math.floor(x / 3600) + "h " + Math.floor(x / 60) % 60 + "m";
const shorten = (mint) => mint.slice(0, 5) + "…" + mint.slice(-5);

// Real-time trade streaming via WebSocket
// Both EVM and Solana use Caddy proxies on the paper EC2
// Configurable via environment variables or window.overnightDeskConfig
const EVM_TRADE_STREAM_URL = window.overnightDeskConfig?.evmTradeStreamUrl ||
  "wss://api-paper-overnight-desk.arc-solis.com/trades/evm";
const SOLANA_TRADE_STREAM_URL = window.overnightDeskConfig?.solanaTradeStreamUrl ||
  "wss://api-paper-overnight-desk.arc-solis.com/trades";
const RECONNECT_DELAY = 5000;

function useTradeStream(chain, poolId, maxSwaps = 100) {
  const [swaps, setSwaps] = useState([]);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const mountedRef = useRef(true);

  // Select URL based on chain
  const streamUrl = chain === "solana" ? SOLANA_TRADE_STREAM_URL : EVM_TRADE_STREAM_URL;

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    try {
      const ws = new WebSocket(streamUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setConnected(true);
        console.log("[trade-stream] Connected to", streamUrl);
        ws.send(JSON.stringify({ type: "getStatus" }));
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setConnected(false);
        console.log("[trade-stream] Disconnected");
        reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY);
      };

      ws.onerror = (err) => {
        console.error("[trade-stream] WebSocket error:", err);
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === "swap") {
            const swap = data;
            if (chain && swap.chain !== chain) return;
            if (poolId && swap.poolId !== poolId) return;
            setSwaps(prev => {
              const updated = [swap, ...prev];
              if (updated.length > maxSwaps) updated.pop();
              return updated;
            });
          }
          if (data.type === "init") {
            const recentSwaps = (data.recentSwaps || [])
              .filter(s => (!chain || s.chain === chain) && (!poolId || s.poolId === poolId))
              .slice(0, maxSwaps);
            setSwaps(recentSwaps);
          }
        } catch (err) {
          console.error("[trade-stream] Parse error:", err);
        }
      };
    } catch (err) {
      console.error("[trade-stream] Connection error:", err);
      reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY);
    }
  }, [chain, poolId, maxSwaps, streamUrl]);

  useEffect(() => {
    setSwaps([]);
    setConnected(false);
    if (!chain || !poolId) return;
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = wsRef.current.onmessage = wsRef.current.onopen = null;
        wsRef.current.close();
      }
    };
  }, [connect, chain, poolId]);

  return { swaps, connected };
}

function swapToTrade(swap) {
  // Handle both EVM and Solana swap formats
  const chain = swap.chain;
  
  // EVM format: amount0, amount1, sender
  if (swap.amount0 !== undefined) {
    const amount0 = BigInt(swap.amount0);
    const side = amount0 > 0n ? "sell" : "buy";
    return {
      id: swap.txHash + "-" + swap.blockNumber,
      at: new Date(swap.timestamp).toISOString(),
      side,
      hash: swap.txHash,
      amount: Math.abs(Number(amount0) / 1e18),
      usd: null,
      maker: swap.sender,
      pool: swap.poolId,
    };
  }
  
  // Solana format: from logs subscription
  return {
    id: swap.signature || swap.txHash + "-" + (swap.slot || swap.blockNumber || 0),
    at: new Date(swap.timestamp || Date.now()).toISOString(),
    side: swap.side || "buy", // parsed by backend
    hash: swap.signature || swap.txHash,
    amount: swap.tokenAmount || null,
    usd: swap.usdAmount || null,
    maker: swap.wallet || swap.sender || null,
    pool: swap.poolId || null,
  };
}

const icons = {
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0",
  bellOff: "m3 3 18 18M10 20a2 2 0 0 0 4 0M7 7c-1 2-1 5-2 7l-2 3h13m2-4V8a6 6 0 0 0-9-5",
  chat: "M20 11.5a7.5 7.5 0 0 1-7.5 7.5H4l1.6-4A7.5 7.5 0 1 1 20 11.5ZM8.5 11h.01m3.5 0h.01m3.49 0h.01",
  close: "m6 6 12 12M18 6 6 18",
  logo: "M2 13h4l3-7 4 12 3-7h6",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  radar: "M12 12l7-7 M12 3a9 9 0 1 0 9 9 M12 7a5 5 0 1 0 5 5 M12 12h.01",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  zoomIn: "M12 5v14M5 12h14",
  zoomOut: "M5 12h14",
  fullscreen: "M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3",
  download: "M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  rotateCcw: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5",
  more: "M12 12h.01M19 12h.01M5 12h.01",
  pencil: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  line: "M4 18 20 6M4 18h4M20 6h-4",
  channel: "M4 7h16M4 12h16M4 17h16",
  fib: "M4 20 20 4M8 20l12-16M12 20l8-16",
  shape: "M4 4h16v16H4zM8 8h8v8H8z",
  brush: "M4 20l4-1 10-10-3-3L5 16l-1 4zM14 6l4 4",
  sliders: "M4 7h10M18 7h2M4 17h2m10 0h6M6 12h12",
  search: "M16 16l4 4 M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
  arrow: "M7 17L17 7 M7 7h10v10",
  shield: "M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10z M9 12l2 2 4-4",
  wallet: "M20 8H4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14H4V8 M16 14h4",
  wave: "M4 17a4 4 0 0 1 4 4 M4 11a10 10 0 0 1 10 10 M4 5a16 16 0 0 1 16 16",
  solana: "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4",
  base: "M12 2l8 5-8 13L4 7z",
  bsc: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 7c2 0 3 1.3 3 3s-1 3-3 3-3-1.3-3-3 1-3 3-3Z",
  eth: "M12 2l7 10-7 12-7-12z",
  robinhood: "M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z",
  elysium: "M12 3v18M4 7l16 10M20 7L4 17",
};
const Icon = ({ name, size = 18 }) => h("svg", { width: size, height: size, viewBox: "0 0 24 24",
  fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round", strokeLinecap: "round",
  "aria-hidden": true }, h("path", { d: icons[name] }));
const tone = (status) => ({
  cleared: "positive", buy: "positive", sell: "info", filtered: "danger", audit_failed: "danger",
  skip: "danger", watch: "violet", needs_audit: "warning", audit_stale: "warning", waiting_pool: "info",
}[status] || "secondary");

function CoinLink({ mint, label, className = "", children }) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return h("div", { className }, children);
  }
  return h("a", {
    className: ["coin-link", className].filter(Boolean).join(" "),
    href: "https://pump.fun/coin/" + mint,
    target: "_blank",
    rel: "noopener noreferrer",
    "aria-label": "Open " + label + " on Pump.fun (new tab)",
  }, children, h(Icon, { name: "arrow", size: 13 }));
}

function Metric({ label, value, detail, icon, variant }) {
  return h(Card, { className: "metric " + (variant || "") },
    h("div", { className: "metric-top" }, h("span", null, label), h(Icon, { name: icon })),
    h("strong", { className: "metric-value" }, value), h("p", null, detail));
}

function HeaderStat({ label, value, detail, icon }) {
  return h("div", { className: "header-stat" },
    h("div", { className: "header-stat-top" }, h("span", null, label), icon && h(Icon, { name: icon, size: 13 })),
    h("strong", { className: "header-stat-value" }, value),
    h("span", { className: "header-stat-detail" }, detail));
}

function ChainSwitcher({ network, select }) {
  return h("div", { className: "chain-switcher", role: "group", "aria-label": "Chain" },
    NETWORKS.map(([id, label]) => h("button", {
      key: id, type: "button", className: "chain-button",
      "aria-pressed": network === id, title: label, "aria-label": label,
      onClick: () => select(id),
    }, h("img", { className: "chain-icon", src: CHAIN_IMAGES[id], alt: "", width: 14, height: 14,
        loading: "eager", decoding: "async", "aria-hidden": true }),
      h("span", { className: "chain-label" }, label))));
}

function EquityChart({ points, starting }) {
  const [selected, setSelected] = useState(null);
  const current = selected == null ? points[points.length - 1] : points[Math.min(points.length - 1, selected)];
  const w = 500, ht = 132, left = 49, right = 478, top = 12, bottom = 101;
  const values = points.map((p) => Number(p.equity_usd));
  const initial = Number(starting);
  const low = Math.floor(Math.min(...values, initial) - 1);
  const high = Math.ceil(Math.max(...values, initial) + 1);
  const start = points[0]?.minute ?? 0;
  const end = points[points.length - 1]?.minute ?? 0;
  const x = (minute) => left + (minute - start) / (end - start || 1) * (right - left);
  const y = (v) => bottom - (v - low) / (high - low) * (bottom - top);
  const coords = points.map((p) => [x(p.minute), y(Number(p.equity_usd))]);
  const path = coords.map(([cx, cy], index) => (index ? "L" : "M") + cx + " " + cy).join(" ");
  const axis = Array.from({ length: 4 }, (_, i) => low + i * (high - low) / 3);
  const times = [...new Set(Array.from({ length: 5 }, (_, i) => Math.round(start + i * (end - start) / 4)))];
  return h(Card, { className: "equity-card" },
    h(CardHeader, null, h("div", null, h(CardTitle, null, "Paper equity"), h(CardDescription, null, "Current Solana session")),
      h("div", { className: "chart-value" }, h("strong", null, money(current?.equity_usd ?? starting)),
        h("span", null, current ? "Minute " + current.minute : "Starting cash"))),
    h(CardContent, null, points.length ? h("svg", { className: "equity", viewBox: "0 0 " + w + " " + ht, preserveAspectRatio: "none",
      role: "img", "aria-label": "Paper equity over session minutes", onPointerLeave: () => setSelected(null),
      onPointerMove: (event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const cursor = (event.clientX - bounds.left) * w / bounds.width;
        setSelected(coords.reduce((best, point, i) =>
          Math.abs(point[0] - cursor) < Math.abs(coords[best][0] - cursor) ? i : best, 0));
      } },
      h("defs", null, h("linearGradient", { id: "equity-fill", x2: "0", y2: "100%" },
        h("stop", { offset: "0%", stopColor: "#6be5ef", stopOpacity: ".28" }),
        h("stop", { offset: "100%", stopColor: "#8460ff", stopOpacity: ".02" }))),
      axis.map((v) => h("g", { key: v },
        h("line", { x1: left, x2: right, y1: y(v), y2: y(v), className: "gridline" }),
        h("text", { x: left - 9, y: y(v) + 4, textAnchor: "end" }, "$" + v.toFixed(high - low < 5 ? 1 : 0)))),
      times.map((t) => h("text", { key: t, x: x(t), y: 122, textAnchor: "middle" }, t + "m")),
      h("line", { x1: left, x2: right, y1: y(initial), y2: y(initial), className: "baseline" }),
      h("path", { d: path + " L" + coords[coords.length - 1][0] + " " + bottom + " L" + left + " " + bottom + " Z", fill: "url(#equity-fill)" }),
      h("path", { d: path, className: "equity-line" }),
      current && h("circle", { cx: x(current.minute), cy: y(Number(current.equity_usd)), r: 4, className: "equity-dot" }))
      : h("div", { className: "chart-empty" }, h(Icon, { name: "activity", size: 26 }), "The equity chart starts with the next paper session.")));
}

function Market({ data }) {
  const market = data.market || {};
  return h(Card, { className: "market-card" },
    h(CardHeader, null, h("div", null, h(CardTitle, null, "Market conditions"), h(CardDescription, null, "BTC and SOL risk signals")),
      h(Badge, { variant: data.market_mode === "GREEN" ? "positive" : data.market_mode === "RED" ? "danger" : "secondary" }, data.market_mode || "Waiting")),
    h(CardContent, null,
      h("div", { className: "market-labels" }, h("span", null, "Asset"), h("span", null, "1h"), h("span", null, "4h")),
      ["btc", "sol"].map((asset) => h("div", { className: "market-line", key: asset },
        h("strong", null, h("i", { className: asset }), asset.toUpperCase()),
        [1, 4].map((period) => h("span", { key: period, className: market[asset + period] < 0 ? "negative" : "up" }, change(market[asset + period]))))),
      h("div", { className: "readiness-note" }, h(Icon, { name: "shield", size: 16 }), h("div", null,
        h("strong", null, data.readiness || "Waiting for the desk"), h("small", null, "Market update ", age(data.market_age), " ago"),
        h("small", null, (data.migrations ?? "—") + " migrations · " + age(data.coverage) + " feed coverage")))));
}

function CoinFeed({ rows, lastRefresh, choose }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const drawer = useRef(null);
  const filterNames = [["all", "All coins"],
    ["audit", "Needs audit"], ["filtered", "Filtered"]];
  const group = rows.filter((r) => filter === "all" ||
    (filter === "audit" && r.status === "needs_audit") ||
    (filter === "filtered" && ["filtered", "audit_failed", "skip"].includes(r.status)));
  const queryText = query.trim().toLowerCase();
  const visible = group.filter((r) =>
    [r.mint, r.name, r.symbol].some((p) => String(p || "").toLowerCase().includes(queryText)));
  const pageCount = Math.max(1, Math.ceil(visible.length / 10));
  const current = Math.min(page, pageCount - 1);
  const inspect = (row) => { setSelected(row); drawer.current.showModal(); };
  const empty = rows.length ? "No coins match these filters." : "Waiting for migration events.";
  return h(Card, { className: "feed-card" },
    h(CardHeader, null, h("div", null, h(CardTitle, null, "Live coin feed"),
      h(CardDescription, null, "Recent Pump.fun migrations screened for PumpSwap liquidity and activity.")),
      h(Badge, { variant: "secondary" }, visible.length + (visible.length === 1 ? " coin" : " coins"))),
    h(CardContent, null,
      h("div", { className: "feed-controls" },
        h("div", { className: "filters", role: "group", "aria-label": "Filter the coin feed" }, filterNames.map(([id, name]) =>
          h(Button, { key: id, type: "button", className: filter === id ? "selected" : "",
            "aria-pressed": filter === id, onClick: () => { setFilter(id); setPage(0); } }, name))),
        h(Field, null, h(Label, { className: "search" }, h(Icon, { name: "search", size: 16 }),
          h(Input, { type: "search", "aria-label": "Search coins", placeholder: "Search coins…", value: query,
            onChange: (e) => { setQuery(e.target.value); setPage(0); } })))),
      h(Table, null, h(TableHeader, null, h(TableRow, null,
        ["Coin", "Score", "Liquidity", "Status", "Detected"].map((col) => h(TableHead, { scope: "col", key: col }, col)))),
      h(TableBody, null, visible.length ? visible.slice(current * 10, (current + 1) * 10).map((r, index) =>
        h(TableRow, { key: r.mint },
          h(TableCell, null, h(CoinLink, { mint: r.mint, label: r.symbol || r.name || r.mint, className: "coin" },
            h("span", { className: "coin-avatar avatar-" + index % 3, "aria-hidden": true }, (r.symbol || r.mint).slice(0, 2).toUpperCase()),
            h("div", null, h("strong", { className: "coin-name" }, r.symbol || shorten(r.mint)),
              h("small", { title: r.mint }, r.name || shorten(r.mint))))),
          h(TableCell, null, h("strong", null, r.score ?? "—"),
            h("small", null, r.score_type || "Pending"),
            r.organic?.share != null && h("small", { title: "Jupiter organic buy volume share (1h)" },
              "Organic " + (100 * r.organic.share).toFixed(1) + "%")),
          h(TableCell, null, money(r.liquidity_usd),
            r.pool && h("a", { href: "#trading-chart", className: "chart-shortcut", onClick: () => choose(r.mint) },
              "Chart", h(Icon, { name: "activity", size: 12 }))),
          h(TableCell, null, h(Badge, { variant: tone(r.status) }, r.status_label),
            h("small", { title: r.detail }, r.detail),
            h(Button, { type: "button", onClick: () => inspect(r) }, "Inspect"), r.provider_error && h("small", { className: "negative" }, "Provider refresh failed")),
          h(TableCell, null, r.seen_at ? time(r.seen_at) : "—",
            r.checked_at && h("small", null, "Checked " + time(r.checked_at))))) :
        h(TableRow, null, h(TableCell, { colSpan: 5, className: "empty" }, empty)))),
      pageCount > 1 && h(Pagination, { "aria-label": "Coin feed pages" },
        h(Button, { type: "button", disabled: current === 0, onClick: () => setPage(current - 1) }, "Previous"),
        h("span", null, `${current + 1} / ${pageCount}`),
        h(Button, { type: "button", disabled: current + 1 === pageCount, onClick: () => setPage(current + 1) }, "Next")),
      h(Drawer, { ref: drawer, "aria-labelledby": "candidate-title" },
        h("h2", { id: "candidate-title" }, selected?.symbol || selected?.name || "Candidate details"),
        selected && h(Item, null, h(Status, { status: selected.status === "cleared" ? "online" : "maintenance" }, selected.status_label),
          h("p", null, selected.detail), h("p", null, "Liquidity " + money(selected.liquidity_usd)),
          h("p", null, "Score " + (selected.score ?? "—")), h("code", null, selected.mint),
          selected.audit_layers && h("ul", null, Object.entries(selected.audit_layers).map(([name, layer]) =>
            h("li", { key: name }, name + " · " + (layer.pass === true ? "Passed" : layer.pass === false ? "Failed" : "Evidence pending")))),
          selected.onchain?.lp_burn && h("p", null, "LP burned: " + selected.onchain.lp_burn.burned_pct.toFixed(2) + "%"),
          selected.onchain?.pool_creator_holdings && h("p", null,
            "Pool creator holdings: " + selected.onchain.pool_creator_holdings.share_pct.toFixed(2) + "%"),
          selected.onchain?.creator_history && h("p", null, "Creator history: " +
            selected.onchain.creator_history.examined + " transactions · " +
            selected.onchain.creator_history.token_outflows.length + " token outflows · " +
            Object.keys(selected.onchain.creator_history.directly_funded_holders).length + " directly funded holders" +
            (selected.onchain.creator_history.has_more ? " · more history available" : "")),
          selected.onchain?.creator_history?.token_outflows.length > 0 && h("ul", null,
            selected.onchain.creator_history.token_outflows.slice(0, 5).map(({ signature, amount_raw }) =>
              h("li", { key: signature }, h("a", { href: "https://solscan.io/tx/" + encodeURIComponent(signature),
                target: "_blank", rel: "noopener noreferrer" }, "Token outflow · " + amount_raw + " raw units")))),
          selected.onchain?.unavailable?.length > 0 && h("p", null,
            "Unavailable: " + selected.onchain.unavailable.join(", "))),
        h("form", { method: "dialog" }, h(Button, null, "Close"))),
      h("p", { className: "feed-foot" }, "Preliminary scores exclude audit penalties and cannot clear a paper entry.",
        lastRefresh && h("span", null, "Updated " + time(lastRefresh) + " WAT"))));
}

function Decisions({ events }) {
  const [sort, setSort] = useState({ col: "at", dir: "desc" });
  const sorted = [...events].sort((a, b) => {
    const va = sort.col === "at" ? (a.at || a.minute * 60 || 0) : (a[sort.col] || "");
    const vb = sort.col === "at" ? (b.at || b.minute * 60 || 0) : (b[sort.col] || "");
    if (typeof va === "number" && typeof vb === "number")
      return sort.dir === "asc" ? va - vb : vb - va;
    const cmp = String(va).localeCompare(String(vb));
    return sort.dir === "asc" ? cmp : -cmp;
  });
  const toggle = (col) => setSort({ col, dir: sort.col === col && sort.dir === "asc" ? "desc" : "asc" });
  const arrow = (col) => sort.col === col ? (sort.dir === "asc" ? " ▲" : " ▼") : "";
  return h(Card, { id: "decisions", className: "decisions" }, h(CardHeader, null,
    h("div", null, h(CardTitle, null, "Paper decisions"), h(CardDescription, null, "Actions recorded by the session engine"))),
    h(CardContent, null, events.length ? h(Table, null,
      h(TableHeader, null, h(TableRow, null,
        h(TableHead, { onClick: () => toggle("at"), style: { cursor: "pointer" } }, "Time", arrow("at")),
        h(TableHead, { onClick: () => toggle("action"), style: { cursor: "pointer" } }, "Action", arrow("action")),
        h(TableHead, { onClick: () => toggle("mint"), style: { cursor: "pointer" } }, "Mint", arrow("mint")),
        h(TableHead, { onClick: () => toggle("reason"), style: { cursor: "pointer" } }, "Reason", arrow("reason")),
        h(TableHead, { onClick: () => toggle("amount_usd"), style: { cursor: "pointer" } }, "Amount", arrow("amount_usd")))),
      h(TableBody, null, sorted.map((event, i) => h(TableRow, { key: i },
        h(TableCell, null, event.at ? time(event.at) : `Minute ${event.minute}`),
        h(TableCell, null, h(Direction, { action: event.action })),
        h(TableCell, null, h(CoinLink, { mint: event.mint, label: event.mint }, h("span", null, shorten(event.mint)))),
        h(TableCell, null, event.reason),
        h(TableCell, null, event.amount_usd ? money(event.amount_usd) : "")))))
    : h("p", { className: "empty" }, "No paper decisions recorded yet.")));
}

const botStates = {
  Running: ["running", "positive"],
  Scheduled: ["scheduled", "info"],
  Standby: ["standby", "secondary"],
  Waiting: ["standby", "secondary"],
  Delayed: ["delayed", "warning"],
  Error: ["error", "danger"],
  Unknown: ["unknown", "secondary"],
  "Not configured": ["unconfigured", "secondary"],
};

function BotCharacter({ character }) {
  return h("div", { className: "bot-character", "data-character": character },
    h("div", { className: "bot-puppet" },
      h("div", { className: "bot-feet" }),
      h("div", { className: "bot-body" }),
      h("div", { className: "bot-face" },
        h("div", { className: "bot-eyes" }, h("span", null), h("span", null)),
        h("span", { className: "bot-mouth" })),
      h("div", { className: "bot-accessory" })));
}

function BotAvatar({ role, motion }) {
  return h("div", { className: "bot-avatar", "data-bot": role, "data-motion": motion, "aria-hidden": true },
    role === "debate"
      ? [h(BotCharacter, { key: "bull", character: "bull" }), h(BotCharacter, { key: "bear", character: "bear" })]
      : h(BotCharacter, { character: role }));
}

function PushPreferences() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const supported = "PushManager" in window && "serviceWorker" in navigator && "Notification" in window;
  const updateSubscription = (subscription, options) => apiFetch("/api/push/subscription", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription, ...options }),
  });
  useEffect(() => {
    let mounted = true;
    async function readState() {
      try {
        if (!supported || Notification.permission !== "granted") return;
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription) return;
        const reply = await updateSubscription(subscription, { check: true });
        if (!reply.ok) throw new Error("Could not check this device’s alert registration.");
        const state = await reply.json();
        if (mounted) setEnabled(state.enabled === true);
      } catch (error) {
        if (mounted) setMessage(error.message);
      } finally { if (mounted) setBusy(false); }
    }
    readState();
    return () => { mounted = false; };
  }, [supported]);

  async function toggle() {
    if (!supported) {
      setMessage("Use a supported browser or open the Home Screen app on iPhone.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const remove = enabled;
      if (!remove && await Notification.requestPermission() !== "granted") {
        throw new Error("Notifications are blocked for this site.");
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw new Error("Reload once the Home Screen worker is ready.");
      let subscription = await registration.pushManager.getSubscription();
      if (!remove && !subscription) {
        const response = await apiFetch("/api/push/config");
        if (!response.ok) throw new Error("Unable to load push settings.");
        const { publicKey } = await response.json();
        if (!publicKey) throw new Error("Push alerts are unavailable on the server.");
        const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
      }
      if (subscription) {
        const result = await updateSubscription(subscription, { remove });
        if (!result.ok) throw new Error("The desk could not save device preferences.");
        if (remove) {
          setEnabled(false);
          await subscription.unsubscribe();
        }
      }
      setEnabled(!remove);
      setMessage(remove ? "Solana fill alerts off." : "Solana fill alerts on for this device.");
    } catch (error) { setMessage(error.message || "Device notifications unavailable."); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(""), 6500);
    return () => clearTimeout(timeout);
  }, [message]);
  const label = busy ? "Checking paper fill alerts" :
    enabled ? "Solana fill alerts on · click to turn off" : "Solana fill alerts off · click to turn on";
  return h("div", { className: "alert-control" },
    h(Button, { type: "button", className: "icon-button", disabled: busy, onClick: toggle,
      "aria-label": "Solana paper fill alerts", "aria-pressed": enabled, "aria-busy": busy, title: label },
      h(Icon, { name: enabled ? "bell" : "bellOff", size: 17 })),
    message && h(Toast, { className: "alert-toast", role: "status" }, message));
}

const NOTICE_PREFS_KEY = "overnight-notification-preferences-v1";
const NOTICE_HISTORY_KEY = "overnight-notification-history-v1";
const DEFAULT_NOTICE_PREFS = { wallet: true, live: true, watchlist: false, bot: false };
function readNoticePrefs() {
  try { return { ...DEFAULT_NOTICE_PREFS, ...JSON.parse(localStorage.getItem(NOTICE_PREFS_KEY) || "{}") }; }
  catch { return DEFAULT_NOTICE_PREFS; }
}
function readNoticeHistory() {
  try { const value = JSON.parse(localStorage.getItem(NOTICE_HISTORY_KEY) || "[]"); return Array.isArray(value) ? value.slice(0, 200) : []; }
  catch { return []; }
}
function ToastStack({ notices, setNotices, exitMessage, failure, onDismissExit }) {
  const dismiss = id => setNotices(previous => previous.filter(row => row.id !== id));
  return h("div", { className: "toast-stack", "aria-live": "polite", "aria-relevant": "additions text" },
    notices.map(item => h("div", { className: "desk-notice " + item.kind, role: item.kind === "error" ? "alert" : "status", key: item.id },
      h("span", null, item.message),
      item.action && h("a", { href: item.action.href, target: item.action.external ? "_blank" : undefined,
        rel: item.action.external ? "noopener noreferrer" : undefined }, item.action.label),
      h(Button, { type: "button", onClick: () => dismiss(item.id), "aria-label": "Dismiss notification" }, "×"))),
    exitMessage ? h("div", { className: "desk-notice neutral", role: "status" },
      h("span", null, exitMessage),
      h(Button, { type: "button", onClick: onDismissExit, "aria-label": "Dismiss message" }, "×")) : null,
    failure ? h("div", { className: "desk-notice error", role: "status" },
      h("span", null, "The desk is reconnecting. Readings may be stale.")) : null);
}

function NotificationCenter({ prefs, setPrefs, history }) {
  const [opened, setOpened] = useState(false);
  const togglePref = key => {
    const next = { ...prefs, [key]: !prefs[key] };
    try { localStorage.setItem(NOTICE_PREFS_KEY, JSON.stringify(next)); } catch { /* Optional persistence. */ }
    setPrefs(next);
  };
  return h(React.Fragment, null,
    h("div", { className: "notification-control" },
      h(Button, { type: "button", className: "icon-button", "aria-label": "Notifications and preferences",
        "aria-expanded": opened, onClick: () => setOpened(value => !value), title: "Notification preferences and history" },
        h(Icon, { name: "bell", size: 17 }), history.length > 0 && h("span", { className: "notification-count" }, Math.min(history.length, 99))),
      opened && h("section", { className: "notification-popover", "aria-label": "Notification preferences" },
        h("div", { className: "notification-popover-head" },
          h("strong", null, "Notifications"),
          h(Button, { type: "button", onClick: () => setOpened(false), "aria-label": "Close notifications" }, "Close")),
        h("div", { className: "notification-switches" },
          [["wallet", "Wallet activity"], ["live", "Live data"], ["watchlist", "Watchlist alerts"], ["bot", "Bot alerts"]]
            .map(([key, label]) => h("label", { key },
              h("span", null, label),
              h("input", { type: "checkbox", checked: prefs[key], onChange: () => togglePref(key) })))),
        h("div", { className: "notification-history" },
          h("strong", null, "History"),
          history.length
            ? history.slice(0, 200).map(item => h("div", { className: "notification-history-item", key: item.id },
                h("span", null, item.message),
                h("small", null, new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))))
            : h("p", { className: "empty" }, "Transaction outcomes and bot alerts will appear here."))
      )
    )
  );
}
const NETWORKS = [["solana", "Solana"], ["arc", "Arc"], ["base", "Base"], ["bsc", "BNB"], ["elysium", "Elysium"], ["eth", "Ethereum"],
  ["robinhood", "Robinhood"], ["x-layer", "X Layer"]];
const CHAIN_IMAGES = {
  solana: "https://coin-images.coingecko.com/asset_platforms/images/5/large/solana.png?1706606708",
  arc: "https://coin-images.coingecko.com/asset_platforms/images/102132310/large/arc.jpg?1787556380",
  base: "https://coin-images.coingecko.com/asset_platforms/images/131/large/base.png?1759905869",
  bsc: "https://coin-images.coingecko.com/asset_platforms/images/1/large/bnb_smart_chain.png?1706606721",
  elysium: "https://coin-images.coingecko.com/asset_platforms/images/303/large/elysium.jpeg?1724915402",
  eth: "https://coin-images.coingecko.com/asset_platforms/images/279/large/ethereum.png?1706606803",
  robinhood: "https://coin-images.coingecko.com/asset_platforms/images/102132299/large/robinhood.png?1782921203",
  "x-layer": "https://s2.coinmarketcap.com/static/img/coins/128x128/3897.png",
};
const EXPLORERS = { solana: "https://solscan.io", arc: "https://explorer.arc.io", base: "https://basescan.org", elysium: "https://elysium.kinetiq.xyz", eth: "https://etherscan.io",
  bsc: "https://bscscan.com", robinhood: "https://robinhoodchain.blockscout.com", "x-layer": "https://www.okx.com/web3/explorer/xlayer" };
const poolURL = (network, pool) => "https://www.geckoterminal.com/" + network + "/pools/" + encodeURIComponent(pool);

function ChainPools({ network, book, now, choose, onExit, exiting }) {
  const position = book?.position;
  const delayed = !book?.source_ok || now - book.observed_at > 300;
  return h(Card, { className: "feed-card" },
    h(CardHeader, null, h("div", null, h(CardTitle, null, "Live pool feed"),
      h(CardDescription, null, book?.source_ok && !delayed ? "Last scan " + time(book.observed_at) + " WAT" : "Waiting for a fresh pool scan")),
      h(Badge, { variant: position ? "positive" : "secondary" }, position ? "Position open" : "1% modeled cost per side")),
    h(CardContent, null,
      position && h("p", null, "Open paper position · ", h("a", { href: "#trading-chart", onClick: () => choose(position.pool) },
        position.name), " · Last mark ", price(position.mark), delayed || now - position.marked_at > 300 ? " (stale)" : "",
        h(Button, { type: "button", variant: "outline", className: "manual-exit", disabled: exiting,
          onClick: () => onExit(network, position) }, exiting ? "Exiting…" : "Exit paper position")),
      book?.rows?.length ? h(Table, null,
        h(TableHeader, null, h(TableRow, null, ["Pool", "Price", "Liquidity", "Status"].map(
          title => h(TableHead, { key: title }, title)))),
        h(TableBody, null, book.rows.map((row, index) => h(TableRow, { key: row.pool + ":" + index },
          h(TableCell, null, h("a", { href: poolURL(network, row.pool), target: "_blank", rel: "noopener noreferrer" }, row.name)),
          h(TableCell, null, price(row.price)), h(TableCell, null, money(row.liquidity)),
          h(TableCell, null, row.status,
            h("a", { href: "#trading-chart", className: "chart-shortcut", onClick: () => choose(row.pool) },
              "Chart", h(Icon, { name: "activity", size: 12 })))))))
        : h("p", { className: "empty", role: "status" }, "Waiting for indexed pools.")));
}

function ChainFills({ network, events }) {
  return h(Card, { id: "decisions", className: "decisions" },
    h(CardHeader, null, h(CardTitle, null, "Paper fills")),
    h(CardContent, null, events.length ? h(Table, null,
      h(TableHeader, null, h(TableRow, null, ["Time (WAT)", "Side", "Pool", "Amount", "Reason"].map(
        title => h(TableHead, { key: title }, title)))),
      h(TableBody, null, events.slice(-12).reverse().map((row, index) => h(TableRow, { key: row.at + ":" + index },
        h(TableCell, null, time(row.at)), h(TableCell, null, h(Direction, { action: row.side })),
        h(TableCell, null, h("a", { href: poolURL(network, row.pool), target: "_blank", rel: "noopener noreferrer" }, row.name)),
        h(TableCell, null, money(row.usd)), h(TableCell, null, row.reason)))))
      : h("p", { className: "empty" }, "No simulated fills yet.")));
}

function ScreeningHistory({ rows }) {
  const [expanded, setExpanded] = useState(false);
  return h(Card, { id: "screening-history" },
    h(CardHeader, null, h(CardTitle, null, "Screening history"),
      h(CardDescription, null, "Changes in migration status before paper entry")),
    h(CardContent, null, rows.length
      ? h(Table, null,
        h(TableHeader, null, h(TableRow, null, ["Time (WAT)", "Coin", "Status", "Reason"].map(
          name => h(TableHead, { key: name }, name)))),
        h(TableBody, { id: "screening-history-rows" }, (expanded ? rows : rows.slice(0, 8)).map(row => h(TableRow, { key: row.id },
          h(TableCell, null, row.ts ? time(row.ts) : "—"),
          h(TableCell, null, h("a", { href: "https://pump.fun/coin/" + encodeURIComponent(row.mint),
            target: "_blank", rel: "noopener noreferrer" }, row.symbol || shorten(row.mint))),
          h(TableCell, null, row.status.replaceAll("_", " ")), h(TableCell, null, row.reason)))))
      : h("p", { className: "empty" }, "Waiting for a screening decision"),
      rows.length > 0 && h("div", { className: "history-actions" },
        h(Button, { type: "button", variant: "outline", className: "history-button", disabled: rows.length <= 8,
          "aria-controls": "screening-history-rows", "aria-expanded": expanded && rows.length > 8,
          onClick: () => setExpanded(!expanded) },
          expanded && rows.length > 8 ? "Show fewer" : "Show recent history"))));
}

function WorkerActivity({ data, chart, disconnected, coin }) {
  const research = disconnected || chart?.stale ? null : chart?.research;
  const asset = coin?.symbol || (coin?.mint ? shorten(coin.mint) : "");
  const researchState = research ? "Running" : chart?.stale ? "Delayed" : "Standby";
  const waiting = coin ? "Waiting for 13 consecutive closed candles" : "Select a coin for chart research";
  const workers = disconnected ? {} : data.workers || {};
  const known = Boolean(workers.observed_at);
  const pending = data.rows.filter((row) => row.status === "needs_audit").length;
  const roles = [
    ["scanner", "Scanner", workers.scanner || "Unknown", known
      ? (data.connected ? "Migration feed connected" : "Waiting for migration feed") +
        " · " + pending + " awaiting audit" +
        (data.scan_observed_at ? " · last scan " + age(data.now - data.scan_observed_at) + " ago" : "")
        : "Waiting for supervisor heartbeat"],
    ["chart", "Chart Reader", chart?.stale ? "Delayed" : chart?.candles?.length ? "Running" : "Standby",
      chart?.stale ? (chart.candles?.length ? "Showing the last available candles" : "Waiting for the candle provider")
        : chart?.candles?.length ? "Reading " + chart.source + " candles" : "Select a coin to load candles"],
    ["forecast", "Forecaster", researchState, research
      ? asset + " · 1h median-return projection " + research.projection_pct + "% · " + research.interval + "m candles"
      : waiting],
    ["risk", "Risk Manager", workers.desk || "Unknown",
      known ? data.readiness + " · " + (data.balance.open_positions || 0) + " open" : "Waiting for supervisor heartbeat"],
    ["debate", "Bull vs Bear", researchState, research
      ? asset + " · Bull: " + research.up_bars + " rising closes, " + research.above_low_pct +
        "% above low. Bear: " + research.down_bars + " falling closes, " + research.below_high_pct + "% below high."
      : waiting],
  ];
  return h(Card, { id: "workers", className: "worker-panel" },
    h(CardHeader, null, h("div", null, h(CardTitle, null, "Bot activity"),
      h(CardDescription, null, known ? "Supervisor seen " + time(workers.observed_at) + " WAT" : "Supervisor heartbeat unavailable"))),
    h(CardContent, { className: "worker-grid" }, roles.map(([role, name, status, detail]) => {
      const [motion, tone] = botStates[status] || botStates.Unknown;
      return h("article", { key: role, className: "worker" },
        h(BotAvatar, { role, motion }),
        h("div", { className: "worker-details" },
          h("div", { className: "worker-heading" }, h("strong", null, name),
            h(Status, { status: tone === "positive" ? "online" : tone === "danger" ? "offline" : "maintenance" }, status)),
          h("p", null, detail)));
    })));
}

const price = (value) => value == null ? "—" : "$" + (value < 0.01
  ? Number(value).toLocaleString("en-US", { maximumSignificantDigits: 6 })
  : Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 }));
const compactUsd = (value) => value == null ? "—" : new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2,
}).format(value);
function useRefreshPanel(endpoint, query, fallback) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await apiFetch(endpoint + "?" + query, { signal: controller.signal });
        if (!response.ok) throw new Error("Market data unavailable");
        const next = await response.json();
        if (!controller.signal.aborted) setResult({ query, data: next });
      } catch {
        if (!controller.signal.aborted) setResult((previous) => ({ query,
          data: { ...(previous?.query === query ? previous.data : {}), ...fallback } }));
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 30000);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [endpoint, query, fallback]);
  return query && result?.query === query ? result.data : null;
}
const chartFallback = { stale: true };
const marketFallback = { quote_stale: true, trades_stale: true };

function chartMarkers(candles, interval, events, trades, mode) {
  const markers = [];
  const times = new Set(candles.map(([stamp]) => stamp));
  const bucket = (stamp) => Math.floor(stamp / (interval * 60)) * interval * 60;
  if (mode === "both" || mode === "pool") {
    const counts = new Map();
    for (const trade of trades) {
      const time = bucket(trade.time);
      if (!times.has(time)) continue;
      const key = time + ":" + trade.side;
      const group = counts.get(key) || { time, side: trade.side, count: 0 };
      group.count++;
      counts.set(key, group);
    }
    for (const { time, side, count } of counts.values()) {
      const buy = side === "buy";
      markers.push({ time, position: buy ? "belowBar" : "aboveBar", shape: "circle",
        color: buy ? "#0e969c" : "#da7b36", text: count > 1 ? String(count) : "", size: 0.65 });
    }
  }
  if (mode === "both" || mode === "paper") {
    for (const event of events) {
      const time = bucket(event.at);
      if (!times.has(time)) continue;
      const buy = event.action === "BUY";
      markers.push({ time, position: buy ? "belowBar" : "aboveBar",
        shape: buy ? "arrowUp" : "arrowDown", color: buy ? "#1a9f76" : "#da5980",
        text: "Paper " + event.action.toLowerCase() });
    }
  }
  return markers.sort((a, b) => a.time - b.time);
}

const CHART_MIN = 270, CHART_MAX = 840, CHART_DEFAULT = 390;
const utcTime = (seconds) => new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "2-digit", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
}).format(seconds * 1000);
const utcDateTime = (seconds) => new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "2-digit", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
}).format(seconds * 1000);
const formatCompact = (value) => new Intl.NumberFormat("en-US", {
  notation: "compact", maximumFractionDigits: 1
}).format(Number(value));
const priceValue = (value, digits) => value == null || !Number.isFinite(Number(value))
  ? "—" : Number(value).toFixed(digits);

const klineCandles = (candles, factor) => candles.map(([time, open, high, low, close, volume]) => ({
  timestamp: time * 1000,
  open: open * factor,
  high: high * factor,
  low: low * factor,
  close: close * factor,
  volume
}));

const klineMarkers = (candles, interval, events, trades, markerMode, factor) => {
  if (markerMode === "none") return [];
  const candlesByTime = new Map(candles.map((candle) => [candle[0], candle]));
  const bucket = (seconds) => Math.floor(seconds / (interval * 60)) * interval * 60;
  const markers = [];
  if (markerMode === "both" || markerMode === "pool") {
    const counts = new Map();
    for (const trade of trades) {
      const time = bucket(trade.time);
      if (!candlesByTime.has(time)) continue;
      const key = time + ":" + trade.side;
      const group = counts.get(key) || { time, side: trade.side, count: 0 };
      group.count++;
      counts.set(key, group);
    }
    for (const { time, side, count } of counts.values()) {
      const candle = candlesByTime.get(time);
      if (!candle) continue;
      const buy = side === "buy";
      const value = (buy ? candle[3] : candle[2]) * factor;
      markers.push({
        time,
        value: Number.isFinite(value) ? value : candle[4] * factor,
        text: (buy ? "▲ " : "▼ ") + count,
        color: buy ? "#0e969c" : "#da7b36"
      });
    }
  }
  if (markerMode === "both" || markerMode === "paper") {
    for (const event of events) {
      const time = bucket(event.at);
      const candle = candlesByTime.get(time);
      if (!candle) continue;
      const buy = event.action === "BUY";
      const rawPrice = Number.isFinite(event.price) ? event.price : candle[4];
      markers.push({
        time,
        value: rawPrice * factor,
        text: "Paper " + event.action.toLowerCase(),
        color: buy ? "#1a9f76" : "#da5980"
      });
    }
  }
  return markers.sort((a, b) => a.time - b.time);
};

const PANE_INDICATORS = new Set([
  "MACD", "RSI", "VOL", "KDJ", "CCI", "OBV", "AVP", "AO", "BIAS", "BRAR",
  "CR", "EMV", "MTM", "PVT", "PSY", "ROC", "VR", "WR"
]);
const INDICATOR_LABELS = {
  MA: "SMA / MA", EMA: "EMA", BOLL: "Bollinger bands", SAR: "SAR", VOL: "Volume pane",
  MACD: "MACD pane", RSI: "RSI pane", KDJ: "KDJ pane", CCI: "CCI pane", OBV: "OBV pane",
  AVP: "AVP pane", AO: "AO pane", BIAS: "BIAS pane", BRAR: "BRAR pane", CR: "CR pane",
  EMV: "EMV pane", MTM: "MTM pane", PVT: "PVT pane", PSY: "PSY pane", ROC: "ROC pane",
  VR: "VR pane", WR: "WR pane", SMA: "SMA", BBI: "BBI", DMA: "DMA", DMI: "DMI", TRIX: "TRIX"
};
const klineIndicatorOptions = (library) => {
  const supported = library?.getSupportedIndicators?.() ||
    ["MA", "EMA", "BOLL", "SAR", "VOL", "MACD", "RSI"];
  return supported.map((name) => [
    name + ":" + (PANE_INDICATORS.has(name) ? "pane" : "overlay"),
    INDICATOR_LABELS[name] || name
  ]);
};

function MarketActivity({ coin, detail, trades, fomoUrl, network }) {
  const [tab, setTab] = useState("Trades");
  const [filter, setFilter] = useState("all");
  const wallets = new Map();
  const filteredTrades = filter === "all" ? trades : trades.filter(t => t.side === filter);
  for (const trade of trades) {
    const stats = wallets.get(trade.wallet) || { buys: 0, sells: 0, volume: 0 };
    stats[trade.side === "buy" ? "buys" : "sells"]++;
    stats.volume += trade.usd;
    wallets.set(trade.wallet, stats);
  }
  const traders = [...wallets].sort(([, a], [, b]) => b.volume - a.volume).slice(0, 12);
  const listing = tab === "Trades" ? filteredTrades.slice(0, 18) : traders;
  const columns = tab === "Trades" ? ["Time", "Side", "Price", "USD size", "Wallet", "Transaction"]
    : ["Wallet", "Buys", "Sells", "Sampled volume"];
  const explorer = EXPLORERS[network];
  const walletLink = (wallet) => explorer ? h("a", {
    href: explorer + (network === "solana" ? "/account/" : "/address/") + encodeURIComponent(wallet),
    target: "_blank", rel: "noopener noreferrer", title: wallet
  }, shorten(wallet)) : h("span", { title: wallet }, shorten(wallet));
  return h("section", { className: "market-activity", "aria-label": "Pool activity" },
    h("div", { className: "activity-toolbar" },
      h("div", { className: "filters", "aria-label": "Market activity views" },
        (network === "solana" ? ["Trades", "Traders", "Research", "Fomo Thesis"] : ["Trades", "Traders"]).map((name) => h(Button, { key: name, type: "button",
          className: tab === name ? "selected" : "", "aria-pressed": tab === name,
          onClick: () => setTab(name) }, name))),
      tab === "Trades" && h("div", { className: "trade-filters", "aria-label": "Trade filter" },
        h("span", { className: "stream-status polled", title: "Polled from GeckoTerminal" }, "●"),
        ["all", "buy", "sell"].map(value => h(Button, { key: value, type: "button",
          className: filter === value ? "selected" : "", "aria-pressed": filter === value,
          onClick: () => setFilter(value) }, value))),
      ["Trades", "Traders"].includes(tab) && h("small", null, detail?.trades_at
        ? (detail.trades_stale ? "Delayed · " : "") + "Pool swaps sampled " + time(detail.trades_at) + " WAT"
        : "GeckoTerminal pool swaps")),
    tab === "Research" ? h("div", { className: "fomo-thesis" },
      ["news", "copy"].map(kind => {
        const item = detail?.signals?.[kind];
        return h("article", { key: kind }, h("strong", null, kind === "copy" ? "Copy pick" : "News"),
          item ? h("p", null, item.summary, " · ", h("a", { href: item.url, target: "_blank",
            rel: "noopener noreferrer" }, "Source · " + time(item.at) + " WAT")) : h("p", null, "No recent source observation"));
      }))
    : tab === "Fomo Thesis" && detail?.signals?.thesis ? h("article", { className: "fomo-thesis" },
      h("p", null, detail.signals.thesis.summary),
      h("a", { href: detail.signals.thesis.url, target: "_blank", rel: "noopener noreferrer" },
        "Source on Fomo · " + time(detail.signals.thesis.at) + " WAT"))
    : tab === "Fomo Thesis" ? h("div", { className: "fomo-thesis" },
      h("a", { className: "fomo-link", href: fomoUrl, target: "_blank", rel: "noopener noreferrer" },
        "Open " + (coin.symbol || coin.name || "token") + " in Fomo", h(Icon, { name: "arrow", size: 14 })),
      h("p", null, "On the token page, open ", h("strong", null, "Feed"),
        " and turn on ", h("strong", null, "Thesis only"), "."),
      h("small", null, "If Fomo opens its home page, sign in and search for this mint:"),
      h("code", null, coin.mint))
      : listing.length ? h(Table, { className: "activity-table" },
        h(TableHeader, null, h(TableRow, null, columns.map((name) => h(TableHead, { key: name }, name)))),
        h(TableBody, null, tab === "Trades" ? listing.map((trade, index) => h(TableRow, { key: trade.id + ":" + index },
          h(TableCell, null, time(trade.time)), h(TableCell, null, h(Badge, { variant: trade.side === "buy" ? "positive" : "danger" }, trade.side)),
          h(TableCell, null, price(trade.price)), h(TableCell, null, money(trade.usd)), h(TableCell, null, walletLink(trade.wallet)),
          h(TableCell, null, explorer ? h("a", { href: explorer + "/tx/" + encodeURIComponent(trade.tx), target: "_blank", rel: "noopener noreferrer" }, "View ↗") : h("span", { title: trade.tx }, shorten(trade.tx)))))
          : traders.map(([wallet, stat]) => h(TableRow, { key: wallet }, h(TableCell, null, walletLink(wallet)),
            h(TableCell, null, stat.buys), h(TableCell, null, stat.sells), h(TableCell, null, money(stat.volume))))))
        : h("p", { className: "empty", role: "status" }, !detail ? "Loading pool activity…" :
          detail.trades_stale ? "Pool trades are temporarily unavailable." : "No recent swaps reported for this pool."));
}

function TradingViewChart({ rows, coin, network, theme, interval, choose, setInterval }) {
  const host = useRef(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  useEffect(() => {
    if (!host.current || !window.TradingView?.widget || !coin) return;
    const subscriptions = new Map();
    const resolutions = ["1", "5", "15", "60"];
    const pricePrecision = (price) => {
      const value = Number(price);
      return value > 0
        ? Math.max(0, Math.min(19, 4 - Math.floor(Math.log10(value))))
        : 8;
    };
    const findSymbol = name => rowsRef.current.find(row => row.id === name || row.symbol === name || row.name === name);
    const datafeed = {
      onReady: callback => setTimeout(() => callback({ supported_resolutions: resolutions, supports_search: true,
        supports_group_request: false, supports_marks: false, supports_timescale_marks: false }), 0),
      searchSymbols: (query, exchange, type, callback) => setTimeout(() => callback(rowsRef.current
        .filter(row => [row.symbol, row.name, row.id].some(value => String(value || "").toLowerCase().includes(query.toLowerCase())))
        .slice(0, 50).map(row => ({ symbol: row.id, full_name: row.id, description: row.name || row.symbol || row.id,
          exchange: network.toUpperCase(), ticker: row.id, type: "crypto" }))), 0),
      resolveSymbol: (name, resolve, reject) => setTimeout(() => {
        const row = findSymbol(name);
        if (!row) { reject("unknown_symbol"); return; }
        resolve({ ticker: row.id, name: row.symbol || row.name || row.id, description: row.name || row.id,
          type: "crypto", session: "24x7", timezone: "Etc/UTC", exchange: network.toUpperCase(),
          minmov: 1, pricescale: 10 ** pricePrecision(row.price), volume_precision: 0, has_intraday: true,
          has_daily: false, has_weekly_and_monthly: false, supported_resolutions: resolutions,
          visible_plots_set: "ohlcv", data_status: "streaming" });
      }, 0),
      getBars: async (symbolInfo, resolution, period, onHistory, onError) => {
        const row = findSymbol(symbolInfo.ticker);
        if (!row) { onError("Unknown pool"); return; }
        try {
          const params = new URLSearchParams({ mint: row.mint, pool: row.pool, network, interval: resolution });
          const response = await apiFetch("/api/candles?" + params, { cache: "no-store" });
          if (!response.ok) throw new Error("Candles unavailable");
          const result = await response.json();
          const bars = (result.candles || []).map(([time, open, high, low, close, volume]) =>
            ({ time: time * 1000, open, high, low, close, volume }))
            .filter(bar => bar.time >= period.from * 1000 && bar.time < period.to * 1000);
          setTimeout(() => onHistory(bars, { noData: bars.length === 0 || (result.candles || []).length < 90 }), 0);
        } catch (error) { setTimeout(() => onError(error.message || "Candles unavailable"), 0); }
      },
      subscribeBars: (symbolInfo, resolution, onRealtime, subscriberUID) => {
        let lastTime = 0;
        const refresh = async () => {
          const row = findSymbol(symbolInfo.ticker);
          if (!row) return;
          try {
            const params = new URLSearchParams({ mint: row.mint, pool: row.pool, network, interval: resolution });
            const response = await apiFetch("/api/candles?" + params, { cache: "no-store" });
            if (!response.ok) return;
            const latest = (await response.json()).candles?.at(-1);
            if (latest && latest[0] * 1000 >= lastTime) {
              lastTime = latest[0] * 1000;
              onRealtime({ time: lastTime, open: latest[1], high: latest[2], low: latest[3], close: latest[4], volume: latest[5] });
            }
          } catch { /* The next poll retries. */ }
        };
        const timer = window.setInterval(refresh, 30000);
        subscriptions.set(subscriberUID, timer);
      },
      unsubscribeBars: subscriberUID => { clearInterval(subscriptions.get(subscriberUID)); subscriptions.delete(subscriberUID); },
    };
    const widget = new window.TradingView.widget({ container: host.current, library_path: "/charting_library/",
      datafeed, symbol: coin.id, interval: String(interval), locale: "en", timezone: "Etc/UTC",
      theme: theme === "light" ? "Light" : "Dark", autosize: true,
      toolbar_bg: "transparent",
      hide_top_toolbar: false,
      hide_side_toolbar: false,
      allow_symbol_change: true,
      save_image: false,
      hide_legend: false,
      supported_resolutions: resolutions,
      enabled_features: ["use_localstorage_for_settings", "study_templates", "display_market_status"],
      disabled_features: ["widget_logo"]
    });
    widget.onChartReady(() => {
      widget.activeChart().onSymbolChanged().subscribe(null, info => { if (findSymbol(info.ticker)) choose(info.ticker); });
      widget.activeChart().onIntervalChanged().subscribe(null, value => setInterval(Number(value)));
    });
    return () => { for (const timer of subscriptions.values()) clearInterval(timer); widget.remove(); };
  }, [coin?.id, network, theme]);
  return h("div", { ref: host, className: "tradingview-chart", "aria-label": "TradingView advanced chart" });
}

function TradingChart({ rows, coin, choose, chart, detail, interval, setInterval, events, open, theme, network, networkLabel, notify, securityPanel }) {
  const [requestedScale, setRequestedScale] = useState("price");
  const [height, setHeight] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("overnight-chart-height"));
      if (saved >= CHART_MIN && saved <= CHART_MAX) return saved;
    } catch { /* Optional persistence. */ }
    return CHART_DEFAULT;
  });
  useEffect(() => {
    try { localStorage.setItem("overnight-chart-height", String(height)); } catch { /* Optional persistence. */ }
  }, [height]);
  const candles = chart?.candles || [];
  const last = candles.at(-1);
  const trades = detail?.trades || [];
  return h(Card, { id: "trading-chart", className: "trading-panel compact" },
    h(CardHeader, { className: "compact" },
      h(CardDescription, null, networkLabel + " · GeckoTerminal"),
      h("div", { className: "chart-header-status" },
        chart?.stale && h(Badge, { variant: "warning" }, last ? "Candles delayed" : "Candles unavailable"),
        chart?.observed_at && h("small", null, "Checked " + time(chart.observed_at) + " WAT"))),
    h(CardContent, null,
      h("div", { className: "chart-summary" },
        coin && open.includes(coin.id) && h(Badge, { variant: "positive" }, "Paper position open")),
      coin
        ? h(TradingViewChart, { rows, coin, network, theme, interval, choose, setInterval })
        : h("p", { className: "empty", role: "status" }, "Waiting for a coin with a known pool.")));
}

function EventTable({ title, description, events, network, empty, showPnl = false }) {
  if (!events.length) {
    return h(Card, { className: "feed-card" },
      h(CardHeader, null, h("div", null, h(CardTitle, null, title), h(CardDescription, null, description))),
      h(CardContent, null, h("p", { className: "empty", role: "status" }, empty)));
  }
  return h(Card, { className: "feed-card" },
    h(CardHeader, null,
      h("div", null, h(CardTitle, null, title), h(CardDescription, null, description)),
      h(Badge, { variant: "secondary" }, events.length + (events.length === 1 ? " event" : " events"))),
    h(CardContent, null,
      h(Table, null,
        h(TableHeader, null, h(TableRow, null,
          ["Time (WAT)", "Side", "Pool", "Amount", showPnl ? "P/L" : "Reason"].map((column) =>
            h(TableHead, { key: column, scope: "col" }, column)))),
        h(TableBody, null, events.slice(0, 200).map((row, index) => h(TableRow, { key: (row.at || row.minute) + ":" + index },
          h(TableCell, null, row.at ? time(row.at) : "Minute " + row.minute),
          h(TableCell, null, h(Direction, { action: row.side || row.action })),
          h(TableCell, null, row.pool
            ? h("a", { href: poolURL(network, row.pool), target: "_blank", rel: "noopener noreferrer" }, row.name || shorten(row.pool))
            : h(CoinLink, { mint: row.mint, label: row.mint }, h("span", null, shorten(row.mint)))),
          h(TableCell, null, money(row.usd ?? row.amount_usd ?? row.cash_usd)),
          h(TableCell, null, row.pnl == null ? "—" : money(row.pnl)),
          h(TableCell, null, row.reason || "—")))))));
}

function TradeStreamTable({ chain, poolId, network, bookEvents, solana, coin, detail, trades }) {
  const [filter, setFilter] = useState("all");
  const { swaps, connected } = useTradeStream(chain, poolId);

  // Convert WebSocket swaps to trade format
  const streamTrades = swaps.map(swapToTrade);
  
  // Convert GeckoTerminal trades to common format (works for both Solana and EVM)
  const geckoTrades = (trades || []).map(trade => ({
    id: trade.id || trade.tx,
    at: new Date(trade.time * 1000).toISOString(),
    side: trade.side,
    hash: trade.tx,
    amount: null, // GeckoTerminal doesn't provide token amount
    usd: trade.usd,
    maker: trade.wallet,
    pool: null,
  }));
  
  // Merge: WebSocket trades first (real-time), then GeckoTerminal trades (polled fallback)
  // Also include bookEvents for EVM chains (paper decisions)
  const bookTrades = !solana ? (bookEvents || []) : [];
  const allTrades = [...streamTrades, ...geckoTrades, ...bookTrades];
  const seen = new Set();
  const deduped = allTrades.filter(trade => {
    if (seen.has(trade.id)) return false;
    seen.add(trade.id);
    return true;
  });

  // Apply filter
  const filtered = deduped.filter(trade =>
    filter === "all" || trade.side === filter
  );

  const filterButtons = [["all", "All"], ["buy", "Buy"], ["sell", "Sell"]];
  const explorer = EXPLORERS[network] || "https://etherscan.io";

  const formatTime = (isoString) => {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Lagos",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }).format(new Date(isoString));
    } catch {
      return "—";
    }
  };

  return h(Card, { className: "feed-card" },
    h(CardHeader, null,
    h("div", { className: "card-header-row" },
      h("div", null,
        h(CardTitle, null,
          h("span", { className: "stream-title" },
            "Pool trades",
            h("span", { className: connected ? "stream-dot connected" : "stream-dot" },
              "•"
            )
          )
        ),
        h(CardDescription, null,
          connected
            ? "Real-time DEX swap events"
            : solana
              ? "Pool swaps sampled from GeckoTerminal"
              : "Recent recorded activity for the selected chain."
        )
      ),
        h("div", { className: "card-header-right" },
          h("div", { className: "trade-filters", role: "group", "aria-label": "Filter trades" },
            filterButtons.map(([id, label]) =>
              h(Button, {
                key: id,
                type: "button",
                className: filter === id ? "selected" : "",
                "aria-pressed": filter === id,
                onClick: () => setFilter(id)
              }, label)
            )
          ),
          h(Badge, { variant: "secondary" },
            filtered.length + (filtered.length === 1 ? " trade" : " trades")
          )
        )
      )
    ),
    h(CardContent, null,
      filtered.length
        ? h(Table, null,
            h(TableHeader, null, h(TableRow, null,
              solana
                ? ["Time (WAT)", "Side", "USD", "Wallet", "Tx"].map(col =>
                    h(TableHead, { key: col, scope: "col" }, col))
                : ["Time (WAT)", "Side", "Amount", "Maker", "Tx"].map(col =>
                    h(TableHead, { key: col, scope: "col" }, col))
            )),
            h(TableBody, null, filtered.slice(0, 100).map((row, idx) =>
              h(TableRow, { key: row.id || idx },
                h(TableCell, null, formatTime(row.at)),
                h(TableCell, null, h(Direction, { action: row.side })),
                solana
                  ? h(TableCell, null, row.usd != null ? "$" + row.usd.toFixed(2) : "—")
                  : h(TableCell, null, row.amount != null ? row.amount.toFixed(4) : "—"),
                h(TableCell, null,
                  row.maker
                    ? h("span", { className: "maker-address" }, shorten(row.maker))
                    : "—"
                ),
                h(TableCell, null,
                  row.hash
                    ? h("a", {
                        href: explorer + "/tx/" + row.hash,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        className: "tx-link"
                      }, shorten(row.hash), h(Icon, { name: "arrow", size: 12 }))
                    : "—"
                )
              )
            ))
          )
        : h("p", { className: "empty", role: "status" },
            poolId ? "Waiting for trades…" : "No pool activity recorded for this chain."
          )
    )
  );
}

function PaperActions({ events }) {
  return h(Card, { className: "feed-card" },
    h(CardHeader, null,
      h("div", null, h(CardTitle, null, "Paper actions"),
        h(CardDescription, null, "Solana BUY/SELL events recorded by the session engine.")),
      h(Badge, { variant: "secondary" }, events.length + (events.length === 1 ? " event" : " events"))),
    h(CardContent, null,
      events.length
        ? h(Table, null,
            h(TableHeader, null, h(TableRow, null,
              ["Time (WAT)", "Side", "Mint", "Reason"].map((column) => h(TableHead, { key: column, scope: "col" }, column)))),
            h(TableBody, null, events.slice(0, 200).map((row, index) => h(TableRow, { key: row.at + ":" + index },
              h(TableCell, null, time(row.at)),
              h(TableCell, null, h(Direction, { action: row.side || row.action })),
              h(TableCell, null, h(CoinLink, { mint: row.mint, label: row.mint }, h("span", null, shorten(row.mint)))),
              h(TableCell, null, row.reason)))))
        : h("p", { className: "empty", role: "status" }, "No paper actions recorded yet.")));
}

function DeskFeed({ solana, info, book, coin, detail, chart, network, failure, onExit, exiting, choose }) {
  const [tab, setTab] = useState("Trades");
  const tabs = solana
    ? ["Trades", "Fills", "Decisions", "Activity", "Audits", "Bots"]
    : ["Trades", "Fills", "Decisions", "Activity", "Audits"];
  const fomoUrl = solana && coin ? "https://fomo.family/tokens/solana/" + coin.mint : null;
  const trades = detail?.trades || [];
  const chartEvents = info.chart_events || [];
  const sessionEvents = info.events || [];
  const bookEvents = book?.events || [];
  const poolId = coin?.pool || book?.position?.pool;
  const panels = {
    "Trades": h(TradeStreamTable, { chain: network, poolId, network, bookEvents, solana, coin, detail, trades }),
    "Fills": solana
      ? h(PaperActions, { events: chartEvents })
      : h(ChainFills, { network, events: bookEvents }),
    "Decisions": solana
      ? h("div", { className: "feed-subgrid" },
          h(Decisions, { events: sessionEvents }),
          h(ScreeningHistory, { rows: info.screening_history || [] }))
      : h(EventTable, { title: "Paper decisions", description: "Session decisions for the selected chain.", events: bookEvents, network, empty: "No paper decisions recorded for this chain.", showPnl: true }),
    "Activity": solana
      ? h(CoinFeed, { rows: info.rows || [], lastRefresh: info.now, choose })
      : h(ChainPools, { network, book, now: info.now, choose, onExit, exiting }),
    "Audits": solana
      ? h("div", { className: "overview-grid" },
          h(EquityChart, { points: info.points || [], starting: info.starting_cash }),
          h(Market, { data: info }))
      : h("div", { className: "empty" }, "No Solana equity or market overview for this chain."),
    "Bots": solana
      ? h(WorkerActivity, { data: info, chart, coin, disconnected: failure })
      : null,
  };
  return h("section", { className: "desk-feed", "aria-label": "Desk activity" },
    h("div", { className: "feed-tabs", role: "tablist", "aria-label": "Desk activity" },
      tabs.map((name) => h("button", {
        key: name, type: "button", role: "tab",
        id: "feed-tab-" + name.toLowerCase().replace(/\s+/g, "-"),
        "aria-selected": tab === name,
        "aria-controls": "feed-panel",
        className: "feed-tab" + (tab === name ? " selected" : ""),
        onClick: () => setTab(name),
      }, name))),
    h("div", { id: "feed-panel", className: "feed-panel", role: "tabpanel",
      "aria-labelledby": "feed-tab-" + tab.toLowerCase().replace(/\s+/g, "-") },
      panels[tab]));
}

const OPENUI_STORAGE = "overnight-openui-dashboards-v1";

function loadOpenUI() {
  if (window.__OpenUI) return Promise.resolve();
  if (loadOpenUI.promise) return loadOpenUI.promise;
  loadOpenUI.promise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "/vendor/openui-bundle.min.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { loadOpenUI.promise = null; resolve(); };
    document.head.appendChild(script);
  });
  return loadOpenUI.promise;
}

function savedOpenUIDashboards() {
  try {
    const value = JSON.parse(localStorage.getItem(OPENUI_STORAGE) || "[]");
    return Array.isArray(value) ? value.slice(0, 24) : [];
  } catch { return []; }
}

function OpenUIResult({ response, streaming, onAction }) {
  const host = useRef(null);
  const root = useRef(null);
  const [openuiReady, setOpenuiReady] = useState(Boolean(window.__OpenUI));
  useEffect(() => {
    if (window.__OpenUI) { setOpenuiReady(true); return; }
    let active = true;
    loadOpenUI().then(() => { if (active) setOpenuiReady(true); });
    return () => { active = false; };
  }, []);
  const openui = openuiReady ? window.__OpenUI : null;
  useEffect(() => {
    if (!host.current || !openui) return;
    root.current = openui.createRoot(host.current);
    return () => { root.current?.unmount(); root.current = null; };
  }, [openui]);
  useEffect(() => {
    if (!root.current || !openui || !response) return;
    root.current.render(openui.React.createElement(openui.Renderer, {
      response, library: openui.openuiChatLibrary, isStreaming: streaming,
      onAction, onError: (errors) => errors.length && console.warn("OpenUI render errors", errors),
    }));
  }, [openui, response, streaming, onAction]);
  if (!openui) return h("p", { className: "openui-setup", role: "status" },
    "OpenUI assets are not built yet. Run the setup commands in README.md, then reload this page.");
  return h("div", { ref: host, className: "openui-result" });
}

async function readOpenUIStream(response, onDelta) {
  if (!response.ok) {
    const fallback = response.status === 503 ? "The analyst is temporarily unavailable." :
      response.status === 401 ? "Your desk session has expired. Sign out and back in." :
        "The analyst request failed (HTTP " + response.status + ").";
    const body = new DOMParser().parseFromString(await response.text(), "text/html");
    const detail = [...body.querySelectorAll("p")].map(node => node.textContent.trim())
      .find(line => line.startsWith("Message: "));
    const message = detail?.slice("Message: ".length).trim();
    if (message?.startsWith("THESYS_API_KEY is not configured")) {
      throw new Error("The analyst needs a Thesys inference API key on the server.");
    }
    throw new Error(message && message.length < 300 ? message : fallback);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.error) throw new Error(event.error);
      if (event.delta) onDelta(event.delta);
    }
    if (done) break;
  }
}

function DeskChat() {
  const [opened, setOpened] = useState(false);
  const [mode, setMode] = useState("analyst");
  const [prompt, setPrompt] = useState("");
  const [title, setTitle] = useState("");
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState(null);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(savedOpenUIDashboards);
  const [editingId, setEditingId] = useState(null);
  const abort = useRef(null);
  const launcher = useRef(null);
  const composer = useRef(null);
  const thread = useRef(null);
  const nearEnd = useRef(true);
  const setOpen = (value) => {
    setOpened(value);
    if (!value) launcher.current?.focus();
  };
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (opened) composer.current?.focus();
  }, [opened]);
  useEffect(() => {
    if (opened && thread.current && nearEnd.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [opened, messages, reply, streaming, error]);

  const store = (items) => {
    setSaved(items);
    try { localStorage.setItem(OPENUI_STORAGE, JSON.stringify(items)); } catch { /* Saving is optional. */ }
  };
  const submit = async (text = prompt, requestedMode = mode, history = messages, saveTitle = title, targetId = editingId) => {
    const question = String(text || "").trim();
    if (!question || streaming) return;
    const nextMessages = [...history, { role: "user", content: question }].slice(-20);
    setPrompt(""); setError(""); setMessages(nextMessages); setReply(null); setStreaming(true);
    nearEnd.current = true;
    abort.current = new AbortController();
    let generated = "";
    try {
      const result = await apiFetch("/api/openui/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: requestedMode, messages: nextMessages }), signal: abort.current.signal,
      });
      await readOpenUIStream(result, (delta) => { generated += delta; setReply(generated); });
      if (generated) setMessages([...nextMessages, { role: "assistant", content: generated }].slice(-20));
      if (requestedMode === "dashboard" && generated) {
        const item = { id: targetId || crypto.randomUUID(), title: saveTitle.trim() || question.slice(0, 48),
          prompt: question, response: generated, updatedAt: Date.now() };
        store([item, ...saved.filter((row) => row.id !== item.id)].slice(0, 24));
        setTitle(""); setEditingId(null);
      }
    } catch (reason) {
      if (reason.name !== "AbortError") setError(reason.message || "OpenUI request failed");
    } finally { setReply(null); setStreaming(false); abort.current = null; }
  };
  const action = (event) => {
    if (event.type === "open_url" && event.params?.url) {
      try {
        const url = new URL(String(event.params.url));
        if (url.protocol === "https:" || url.protocol === "http:") window.open(url.href, "_blank", "noopener,noreferrer");
      } catch { /* A generated link can be malformed. */ }
    } else if (event.humanFriendlyMessage) {
      const values = event.formState ? "\nForm values: " + JSON.stringify(event.formState) : "";
      submit(event.humanFriendlyMessage + values);
    }
  };
  const refreshSaved = (item) => {
    setMode("dashboard"); setTitle(item.title);
    submit(item.prompt, "dashboard", [], item.title, item.id);
  };
  return h("div", { className: "desk-chat" },
    h(Button, { ref: launcher, type: "button", className: "chat-launcher", onClick: () => setOpen(!opened),
      "aria-expanded": opened, "aria-controls": "desk-chat-panel", "aria-label": opened ? "Close desk chat" : "Open desk chat",
      title: opened ? "Close desk chat" : "Open desk chat" }, h(Icon, { name: opened ? "close" : "chat", size: 22 })),
    h("section", { id: "desk-chat-panel", className: "chat-panel", hidden: !opened,
      role: "dialog", "aria-labelledby": "desk-chat-title",
      onKeyDown: (e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } } },
      h("header", { className: "chat-header" }, h(Icon, { name: "chat", size: 19 }),
        h("h2", { id: "desk-chat-title" }, "Desk chat"),
        h("select", { value: mode, disabled: streaming, "aria-label": "Chat mode", onChange: (e) => setMode(e.target.value) },
          h("option", { value: "analyst" }, "Analyst"), h("option", { value: "dashboard" }, "Dashboard builder")),
        h(Button, { type: "button", className: "icon-button", "aria-label": "Collapse desk chat",
          onClick: () => setOpen(false) }, h(Icon, { name: "close", size: 16 }))),
      h(MessageScroller, { ref: thread, className: "chat-thread", "aria-label": "Conversation", role: "log",
        tabIndex: 0, onScroll: (event) => {
          const node = event.currentTarget;
          nearEnd.current = node.scrollHeight - node.clientHeight - node.scrollTop < 56;
        } },
        !messages.length && h("p", { className: "chat-empty" }, "Ask about a scan, a paper fill, or market conditions."),
        messages.map((turn, i) => h(Message, { key: i, "data-role": turn.role,
          "aria-label": turn.role === "user" ? "You" : "Desk analyst" },
          h(Bubble, null, turn.role === "user" ? turn.content :
            h(OpenUIResult, { response: turn.content, streaming: false, onAction: action })))),
        streaming && h(Message, { "data-role": "assistant" }, h(Bubble, null,
          reply ? h(OpenUIResult, { response: reply, streaming: true, onAction: action }) : h("span", { role: "status" }, "Thinking…"))),
        error && h("p", { className: "openui-error", role: "alert" }, error)),
      h(PromptInput, { onSubmit: (event) => { event.preventDefault(); submit(); } },
        mode === "dashboard" && h(Input, { value: title, maxLength: 80, onChange: (event) => setTitle(event.target.value),
          placeholder: "Dashboard title", "aria-label": "Dashboard title" }),
        h("textarea", { ref: composer, value: prompt, maxLength: 12000, rows: 2, onChange: (event) => setPrompt(event.target.value),
          placeholder: mode === "analyst" ? "Message the analyst…" : "Describe a dashboard…", "aria-label": "Message",
          onKeyDown: (event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault(); submit();
          } }),
        h("div", { className: "openui-actions" },
          editingId && h(Button, { type: "button", onClick: () => { setEditingId(null); setTitle(""); setPrompt(""); } }, "Cancel edit"),
          streaming ? h(Button, { type: "button", onClick: () => abort.current?.abort() }, "Stop") :
            h(Button, { type: "submit", disabled: !prompt.trim(), className: "openui-submit" },
              mode === "analyst" ? "Send" : editingId ? "Update and save" : "Build and save"))),
      mode === "dashboard" && h("details", { className: "saved-dashboards" },
        h("summary", null, "Saved dashboards (" + saved.length + ")"),
        saved.length ? h("div", { className: "saved-grid" }, saved.map((item) => h("article", { key: item.id, className: "saved-dashboard" },
          h("div", { className: "saved-dashboard-head" }, h("div", null, h("strong", null, item.title),
            h("small", null, new Date(item.updatedAt).toLocaleString("en-NG"))),
            h("div", { className: "saved-controls" },
              h(Button, { type: "button", onClick: () => refreshSaved(item) }, "Refresh"),
              h(Button, { type: "button", onClick: () => { setPrompt(item.prompt); setTitle(item.title); setEditingId(item.id); } }, "Edit prompt"),
              h(Button, { type: "button", onClick: () => {
                if (window.confirm("Delete this saved dashboard from this browser?")) store(saved.filter((row) => row.id !== item.id));
              } }, "Delete"))),
          h(OpenUIResult, { response: item.response, streaming: false, onAction: action }))))
          : h("p", { className: "empty" }, "Generated dashboards will be saved here."))));
}


function initialTheme() {
  try {
    const saved = localStorage.getItem("overnight-theme");
    return ["light", "dark", "system"].includes(saved) ? saved : "dark";
  } catch { return "dark"; }
}

function PaperRisk({ network, label, settings, update, notify }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const solana = network === "solana";
  const fields = [
    ["size_pct", "Position size (% of available cash)", 0.01, 100, solana ? "Strategy sizing" : "$5 per entry"],
    ["liquidity_usd", "Liquidity floor (USD)", 0, 1000000000, "20000"],
    ["take_profit_pct", "Take profit (%)", 0.01, 10000, solana ? "Strategy target" : "25"],
  ];

  async function submit(values) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/api/paper-risk", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ network, settings: values }) });
      if (!response.ok) throw new Error("Could not save risk settings.");
      update(network, values);
      setRevision(value => value + 1);
      setMessage(Object.keys(values).length ? "Paper risk saved." : "Default paper risk restored.");
      notify("success", Object.keys(values).length ? "Paper risk settings saved." : "Default settings restored.");
    } catch (error) { setMessage(error.message); notify("error", error.message, { persistent: true }); }
    finally { setBusy(false); }
  }

  return h("details", { className: "paper-risk card" },
    h("summary", null, "Paper risk · " + label),
    h("form", { key: revision + ":" + JSON.stringify(settings), onSubmit: (event) => {
      event.preventDefault();
      const input = new FormData(event.currentTarget);
      const values = Object.fromEntries(fields.flatMap(([name]) =>
        input.get(name) === "" ? [] : [[name, Number(input.get(name))]]));
      submit(values);
    } },
      h("p", null, "Changes apply to new candidates. Leave a field blank to use its default."),
      solana && h("p", null, "Solana strategy caps and partial exits still apply. Setting a liquidity floor also adds an exit threshold."),
      h("fieldset", { className: "risk-fields", disabled: busy }, fields.map(([name, caption, min, max, placeholder]) =>
        h(Label, { key: name }, caption, h(Input, { type: "number", name, min, max, step: "any",
          defaultValue: settings[name] ?? "", placeholder })))),
      h("div", { className: "risk-actions" },
        h(Button, { type: "submit", disabled: busy, className: "risk-save" }, busy ? "Saving…" : "Save settings"),
        h(Button, { type: "button", disabled: busy, onClick: () => submit({}) }, "Reset to defaults"),
        message && h("span", { role: "status" }, message))));
}

function App({ onSignOut }) {
  const [preference, setPreference] = useState(initialTheme);
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const [section, setSection] = useState(() => location.hash === "#chain-paper" ? "coin-feed" : location.hash.slice(1) || "dashboard");
  const [network, setNetwork] = useState(() => location.hash === "#chain-paper" ? "base" : "solana");
  const [selection, choose] = useState("");
  const [interval, setInterval] = useState(5);
  const selectNetwork = (id) => { setNetwork(id); choose(""); };
  const theme = preference === "system" ? (systemDark ? "dark" : "light") : preference;
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const system = (event) => setSystemDark(event.matches);
    const navigate = () => {
      const target = location.hash.slice(1) || "dashboard";
      if (target === "chain-paper") {
        selectNetwork("base");
        document.getElementById("coin-feed")?.scrollIntoView?.();
      }
      setSection(target === "chain-paper" ? "coin-feed" : target);
    };
    media.addEventListener("change", system);
    window.addEventListener("hashchange", navigate);
    if (location.hash === "#chain-paper") navigate();
    return () => { media.removeEventListener("change", system); window.removeEventListener("hashchange", navigate); };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("overnight-theme", preference); } catch { /* Optional persistence. */ }
  }, [theme, preference]);
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState(false);
  const [noticePrefs, setNoticePrefs] = useState(readNoticePrefs);
  const [notices, setNotices] = useState([]);
  const [noticeHistory, setNoticeHistory] = useState(readNoticeHistory);
  const outageRef = useRef({ dashboard: false, chart: false });
  const botAttentionRef = useRef(false);
  const walletStateRef = useRef({ accounts: [], chain: "" });
  const notify = (kind, message, options = {}) => {
    const id = options.id || crypto.randomUUID();
    const item = { id, kind, message, action: options.action || null, persistent: Boolean(options.persistent), createdAt: Date.now() };
    setNotices(previous => [item, ...previous.filter(row => row.id !== id)].slice(0, 5));
    if (options.history) setNoticeHistory(previous => {
      const next = [{ ...item }, ...previous.filter(row => row.id !== id)].slice(0, 50);
      try { localStorage.setItem(NOTICE_HISTORY_KEY, JSON.stringify(next)); } catch { /* Optional persistence. */ }
      return next;
    });
    if (!item.persistent) window.setTimeout(() => setNotices(previous => previous.filter(row => row.id !== id)), 5000);
    return id;
  };
  useEffect(() => {
    try { localStorage.setItem(NOTICE_PREFS_KEY, JSON.stringify(noticePrefs)); } catch { /* Optional persistence. */ }
  }, [noticePrefs]);
  useEffect(() => {
    const provider = window.ethereum;
    if (!provider?.on || !noticePrefs.wallet) return;
    let active = true;
    provider.request?.({ method: "eth_accounts" }).then(accounts => {
      if (active) walletStateRef.current.accounts = accounts || [];
    }).catch(() => {});
    provider.request?.({ method: "eth_chainId" }).then(chain => {
      if (active) walletStateRef.current.chain = chain;
    }).catch(() => {});
    const accountsChanged = accounts => {
      const previous = walletStateRef.current.accounts;
      walletStateRef.current.accounts = accounts || [];
      if (!previous.length && accounts?.length) {
        provider.request?.({ method: "eth_chainId" }).then(chain => notify("success", "Wallet connected to " +
          (chain === "0x1" ? "Ethereum" : chain === "0x2105" ? "Base" : "your network"))).catch(() => notify("success", "Wallet connected"));
      }
      if (previous.length && !accounts?.length) notify("neutral", "Wallet disconnected.");
    };
    const chainChanged = chain => {
      const previous = walletStateRef.current.chain;
      walletStateRef.current.chain = chain;
      if (previous && previous !== chain) notify("success", "Wallet connected to " +
        (chain === "0x1" ? "Ethereum" : chain === "0x2105" ? "Base" : "the selected network"));
    };
    provider.on("accountsChanged", accountsChanged);
    provider.on("chainChanged", chainChanged);
    const walletEvent = event => {
      const detail = event.detail || {};
      if (detail.type === "switch-failed") notify("error", "Network switch failed. Open your wallet and retry the switch.", { persistent: true });
      else if (detail.type === "signature-declined") notify("neutral", "Signature declined. Transfer canceled.");
      else if (detail.type === "transaction") {
        const hash = detail.hash;
        const explorer = detail.explorer || "https://etherscan.io/tx/";
        const href = hash ? explorer + encodeURIComponent(hash) : null;
        const id = "tx:" + (hash || detail.id || crypto.randomUUID());
        if (detail.status === "submitted") notify("pending", "Transfer submitted. Waiting for confirmation.",
          { id, persistent: true, action: href && { href, external: true, label: "View transaction" } });
        if (["confirmed", "failed"].includes(detail.status)) notify(detail.status === "confirmed" ? "success" : "error",
          detail.status === "confirmed" ? "Transfer confirmed." : "Transfer failed.",
          { id, history: true, persistent: detail.status === "failed", action: href && { href, external: true, label: "View transaction" } });
      }
    };
    window.addEventListener("desk:wallet", walletEvent);
    return () => {
      active = false;
      provider.removeListener?.("accountsChanged", accountsChanged);
      provider.removeListener?.("chainChanged", chainChanged);
      window.removeEventListener("desk:wallet", walletEvent);
    };
  }, [noticePrefs.wallet]);
  const [exitBusy, setExitBusy] = useState(false);
  const [exitMessage, setExitMessage] = useState("");
  useEffect(() => {
    if (!exitMessage) return;
    const timer = setTimeout(() => setExitMessage(""), 6500);
    return () => clearTimeout(timer);
  }, [exitMessage]);
  useEffect(() => {
    let active = true;
    let timer;
    const abort = new AbortController();
    async function refresh() {
      try {
        const response = await apiFetch("/api/dashboard", { cache: "no-store", signal: abort.signal });
        if (!response.ok) throw new Error("Snapshot unavailable");
        const next = await response.json();
        if (active) { setData(next); setFailure(false); }
      } catch {
        if (active) setFailure(true);
      } finally {
        if (active) timer = setTimeout(refresh, 5000);
      }
    }
    refresh();
    return () => { active = false; abort.abort(); clearTimeout(timer); };
  }, []);
  const info = data || { rows: [], balance: {}, points: [], events: [], market: {}, starting_cash: 0 };
  const solana = network === "solana";
  const networkLabel = NETWORKS.find(([id]) => id === network)[1];
  const book = info.evm_paper?.[network];
  const position = book?.position;
  const open = solana ? info.open_mints || [] : position ? [position.pool] : [];
  const evmRows = book?.rows || [];
  const pools = position && !evmRows.some(row => row.pool === position.pool) ? [position, ...evmRows] : evmRows;
  const chartRows = solana
    ? info.rows.filter(row => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(row.pool)).map(row => ({ ...row, id: row.mint }))
    : pools.map(row => ({ ...row, id: row.pool, mint: row.token }));
  const coin = chartRows.find(row => row.id === selection) ||
    chartRows.find(row => open.includes(row.id)) || chartRows[0];
  const mint = coin?.mint, pool = coin?.pool;
  const params = mint && pool ? { mint, pool, ...(solana ? {} : { network }) } : null;
  const chart = useRefreshPanel("/api/candles", params ? new URLSearchParams({ ...params, interval }).toString() : "", chartFallback);
  const detail = useRefreshPanel("/api/market-detail", params ? new URLSearchParams(params).toString() : "", marketFallback);
  const events = solana ? (info.chart_events || []).filter(event => event.mint === mint) :
    (book?.events || []).filter(event => event.pool === pool).map(event => ({ ...event, action: event.side }));
  const feedReady = solana ? info.connected : book?.source_ok && info.now - book.observed_at <= 300;
  const feedBadge = failure ? "Reconnecting" : feedReady ? "Feed live" : "Feed waiting";
  const positionValue = position ? Number(position.units || 0) * Number(position.mark || 0) : 0;
  const portfolioValue = solana ? Number(info.balance?.equity_usd ?? info.starting_cash ?? 0) : Number(book?.cash || 0) + positionValue;
  const openCount = open.length;
  const poolCount = solana ? (info.rows || []).length : (book?.rows || []).length;
  const lastScan = solana ? info.scan_observed_at : book?.observed_at;
  const positionName = position ? position.name : open[0] || null;
  useEffect(() => {
    if (!noticePrefs.live) {
      outageRef.current.dashboard = false;
      outageRef.current.chart = false;
      setNotices(previous => previous.filter(item => !["outage:dashboard", "outage:chart"].includes(item.id)));
      return;
    }
    const disconnected = Boolean(data) && (failure || !feedReady);
    if (disconnected && !outageRef.current.dashboard) {
      outageRef.current.dashboard = true;
      notify("error", "Live data interrupted. Reconnecting…", { id: "outage:dashboard", persistent: true });
    } else if (!disconnected && outageRef.current.dashboard) {
      outageRef.current.dashboard = false;
      notify("success", "Live data restored", { id: "outage:dashboard" });
    }
    const chartDown = Boolean(chart?.stale);
    if (chartDown && !outageRef.current.chart) {
      outageRef.current.chart = true;
      notify("error", "Chart data interrupted. Reconnecting…", { id: "outage:chart", persistent: true });
    } else if (!chartDown && outageRef.current.chart) {
      outageRef.current.chart = false;
      notify("success", "Live data restored", { id: "outage:chart" });
    }
  }, [data, failure, feedReady, chart?.stale, noticePrefs.live]);
  useEffect(() => {
    if (!noticePrefs.bot) {
      botAttentionRef.current = false;
      setNotices(previous => previous.filter(item => item.id !== "bot:attention"));
      return;
    }
    const workers = data?.workers || {};
    const attention = Boolean(data && (workers.desk === "Error" || workers.scanner === "Error" ||
      /trading paused|permission expired/i.test(String(data.readiness || ""))));
    if (attention && !botAttentionRef.current) notify("error",
      /permission expired/i.test(String(data?.readiness || "")) ? "Trading paused. Session permission expired." : "Trading paused. Bot needs attention.",
      { id: "bot:attention", persistent: true, history: true, action: { href: "#workers", label: "Open bot" } });
    if (!attention && botAttentionRef.current) setNotices(previous => previous.filter(item => item.id !== "bot:attention"));
    botAttentionRef.current = attention;
  }, [data, noticePrefs.bot]);
  useEffect(() => {
    const crossed = event => {
      if (!noticePrefs.watchlist) return;
      const detail = event.detail || {};
      if (!detail.crossed) return;
      notify("success", "A watched pool crossed your liquidity threshold", {
        id: "watch:" + (detail.pool || crypto.randomUUID()),
        action: detail.href ? { href: detail.href, external: true, label: "Open pool" } : null,
      });
    };
    window.addEventListener("desk:watch-pool", crossed);
    return () => window.removeEventListener("desk:watch-pool", crossed);
  }, [noticePrefs.watchlist]);
  async function exitPosition(networkId, openPosition) {
    if (!window.confirm(`Close the ${openPosition.name} paper position at its last observed mark (${price(openPosition.mark)})?`)) return;
    setExitBusy(true); setExitMessage("");
    try {
      const response = await apiFetch("/api/paper-position/exit", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network: networkId, confirm: true }) });
      if (!response.ok) throw new Error("The paper position could not be closed. Refresh and try again.");
      setExitMessage("Paper position closed at its last observed mark.");
      const refreshed = await apiFetch("/api/dashboard", { cache: "no-store" });
      if (refreshed.ok) setData(await refreshed.json());
    } catch (error) { setExitMessage(error.message || "The paper position could not be closed."); }
    finally { setExitBusy(false); }
  }
  return h("div", { className: "desk-shell" },
      h("a", { className: "skip-link", href: "#dashboard" }, "Skip to dashboard"),
      h("header", { className: "page-header page-header--dock" },
        h("div", { className: "header-stats header-stats--left" },
          h(HeaderStat, { label: "Portfolio", value: money(portfolioValue),
            detail: solana ? "Solana paper equity" : networkLabel + " paper cash", icon: "wallet" }),
          h(HeaderStat, { label: "Indexed pools", value: String(poolCount),
            detail: lastScan ? "Last scan " + time(lastScan) + " WAT" : "Waiting for scan", icon: "radar" }),
          h(HeaderStat, { label: "Positions", value: String(openCount),
            detail: positionName ? positionName + " open" : "Flat", icon: "activity" })),
        h("div", { className: "header-chain-center" },
          h(ChainSwitcher, { network, select: selectNetwork })),
        h(Menubar, { className: "header-badges header-badges--right", role: "group", "aria-label": "Desk controls" },
          h(Status, { status: failure ? "offline" : feedReady ? "online" : "maintenance" }, feedBadge),
          h(ThemeSwitcher, { value: preference, onChange: setPreference }),
          h(NotificationCenter, { prefs: noticePrefs, setPrefs: setNoticePrefs, history: noticeHistory }),
          h(Button, { type: "button", onClick: onSignOut }, "Sign out"))),
      h("main", { className: "workspace", id: "dashboard" },
        !data && !failure && h("p", { className: "desk-loading", role: "status" }, h(Spinner), "Loading desk"),
        h("section", { id: "coin-feed", className: "market-workspace", "aria-label": "Markets" },
          h("span", { id: "chain-paper", "aria-hidden": true }),
          h("div", { className: "desk-layout" },
            h("div", { className: "desk-chart-column" },
              h(TradingChart, { rows: chartRows, coin, choose, chart, detail, interval, setInterval, open, theme,
                events, network, networkLabel, notify }),
              h(DeskFeed, { solana, info, book, coin, detail, chart, network, failure, onExit: exitPosition, exiting: exitBusy, choose })),
            h("aside", { className: "desk-risk-column desk-risk-column--narrow", "aria-label": "Risk settings" },
              !solana && mint && pool && h("desk-security", { network, token: mint, pool, price: coin?.price, liquidity: coin?.liquidity, report: JSON.stringify(coin?.security) }),
              info.paper_risk && h(PaperRisk, { key: network, network, label: networkLabel, settings: info.paper_risk[network] || {}, notify,
                update: (id, values) => setData(previous => ({ ...previous, paper_risk: { ...previous.paper_risk, [id]: values } })) })))),
        h(ToastStack, { notices, setNotices, exitMessage, failure, onDismissExit: () => setExitMessage("") })),
    h(DeskChat));

}

document.documentElement.dataset.theme = initialTheme() === "light" ? "light" : "dark";
function DeskAccess() {
  const [authenticated, grant] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [booting, setBooting] = useState(Boolean(readSessionAuthorization()));
  useEffect(() => {
    const stored = readSessionAuthorization();
    if (!stored) { setBooting(false); return; }
    sessionAuthorization = stored;
    let active = true;
    apiFetch("/api/dashboard", { cache: "no-store" }).then(response => {
      if (!active) return;
      if (response.ok) grant(true);
      else {
        sessionAuthorization = undefined;
        persistSessionAuthorization(null);
        setError("Your desk session has expired. Sign in again.");
      }
      setBooting(false);
    }).catch(() => {
      if (!active) return;
      setBooting(false);
      setError("The desk API could not be reached. Sign in again when it is available.");
    });
    return () => { active = false; };
  }, []);
  if (authenticated) return h(App, { onSignOut: () => { sessionAuthorization = undefined; persistSessionAuthorization(null); grant(false); } });
  if (booting) return h("main", { className: "startup" },
    h("p", { className: "desk-loading", role: "status" }, h(Spinner), "Restoring desk session…"));
  async function signIn(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    setPending(true);
    setError("");
    try {
      const bytes = new TextEncoder().encode("desk:" + input.get("password"));
      sessionAuthorization = "Basic " + btoa(Array.from(bytes, (value) => String.fromCharCode(value)).join(""));
      const response = await apiFetch("/api/dashboard", { cache: "no-store" });
      if (response.status === 401) {
        sessionAuthorization = undefined;
        persistSessionAuthorization(null);
        setError("The desk password was rejected.");
      } else if (!response.ok) {
        sessionAuthorization = undefined;
        persistSessionAuthorization(null);
        setError("The desk is temporarily unavailable.");
      } else {
        persistSessionAuthorization(sessionAuthorization);
        grant(true);
      }
    } catch {
      sessionAuthorization = undefined;
      persistSessionAuthorization(null);
      setError("The desk API could not be reached.");
    } finally {
      form.reset();
      setPending(false);
    }
  }
  return h("main", { className: "startup" },
    h(Card, null, h(CardHeader, null, h("div", null, h(CardTitle, null, "Overnight Desk"),
      h(CardDescription, null, "Sign in with your existing paper desk password.")),
      h(Badge, { variant: "violet" }, "PAPER")),
      h(CardContent, null, h("form", { className: "desk-login", onSubmit: signIn },
        h(Label, { htmlFor: "desk-password" }, "Desk password"),
        h(Input, { id: "desk-password", name: "password", type: "password",
          required: true, autoComplete: "current-password", autoFocus: true }),
        error && h("p", { role: "alert" }, error),
        h(Button, { type: "submit", disabled: pending }, pending ? "Signing in…" : "Sign in")))));
}
ReactDOM.createRoot(document.getElementById("root")).render(h(DeskAccess));
