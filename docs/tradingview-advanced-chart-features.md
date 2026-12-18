# Overnight Desk paper chart — TradingView feature study and KLineCharts build

> **Historical note:** the current paper chart uses TradingView Advanced Charts (CL v33.1.0) with the custom datafeed in `public/dashboard.js`. The KLineCharts pane described below was removed from the build. This document is retained as the feature study/comparison record; it is not a description of the current runtime.

This document has two jobs:

1. **Study**: catalogue the features users expect from TradingView Advanced Charts.
2. **Build**: show which of those features this paper desk implements with KLineCharts 10.1.1, which are partial, and which belong to the trading platform rather than the chart pane.

The build is intentionally scoped to the **paper Overnight Desk** (`overnight-desk-web`). It uses the desk's existing GeckoTerminal/paper-engine candles and trades; it does not claim to be a TradingView licence, a full Trading Platform replacement, or a live broker UI.

---

## 1. TradingView Advanced Charts — feature catalogue

TradingView's charting product is large and version-dependent. The catalogue below groups the capabilities that matter to a paper-trading desk. Counts such as "100+ indicators" and "110+ drawing tools" are approximate catalogue ranges, not a promise that every build exposes every tool.

### 1.1 Price presentation and chart types

| Area | TradingView examples | Notes |
|---|---|---|
| Canvas types | Candlesticks, bars, line, area, step line, hollow candles, Heikin Ashi, Kagi, Renko, Point & Figure | Different visual encodings of the same OHLCV/time series |
| Volume | Separate volume pane, volume overlay, volume colouring, up/down volume | Volume is usually a separate pane or overlay |
| Scale | Price scale, log scale, percentage scale, market-cap/float-adjusted scale, hidden/extended scales | Scale affects every pane in a linked layout |
| Sessions | Regular hours, extended hours, session breaks, futures/forex/crypto calendars | Determines which bars are shown and how gaps render |
| Comparison | Symbol comparison, relative performance, correlated symbols | Usually a separate pane or overlay |
| Custom series | Renko/Renko-style derived series, range bars, heikinashi computation | Requires a data/calculation layer, not just a drawing |

### 1.2 Indicators and analysis

| Area | TradingView examples | Notes |
|---|---|---|
| Built-in studies | Moving averages (SMA/EMA/WMA), MACD, RSI, Stochastic, Bollinger Bands, ATR, ADX, OBV, volume oscillators, momentum, volatility, trend | Many are overlay studies; many are separate-pane studies |
| Indicator settings | Length, source, smoothing, signal, thresholds, offset, colour/line style | Users expect per-instance settings, not just on/off |
| Panes | Main price pane, volume pane, oscillator panes, synchronized panes, hidden panes, split/resize panes | Pane management is a core chart capability |
| Alerts | Price-level, indicator-condition, crossing, alert-once/once-per-bar, webhook/notification | Alerts can be attached to studies and drawings |
| Calculations | Custom studies, scripts, formulas, backtest/strategy indicators | Requires a scripting/calculation engine |
| Technical recognition | Pattern recognition, support/resistance detection, measurement | Usually a separate analysis feature; availability varies |

### 1.3 Drawings and annotations

| Area | TradingView examples | Notes |
|---|---|---|
| Lines | Trend line, horizontal/vertical line, ray, parallel line, channel, price/anchor line | Click-drag or click-click creation |
| Fib/cycles | Fibonacci retracement/extension/time zone, pitchforks, cycles, Gann-style tools | Geometric calculations and multi-point anchors |
| Shapes | Rectangle, ellipse, circle, text, note, brush/freehand, measurement | Different interaction models |
| Drawing management | Select/move/resize/delete, lock/visible/z-order, duplicate, trend attack, templates | Drawings are persistent chart objects |
| Annotations | Labels, arrows, countdown, date/time markers, notes | Often tied to a drawing or a price/time anchor |

### 1.4 Navigation, input, and display

| Area | TradingView examples | Notes |
|---|---|---|
| Time navigation | Interval switching (1m–1M), range/calendar, zoom/scroll, right-edge offset, bar-spacing | The chart must request the right period/history |
| Symbols | Symbol search, watchlist, recent/pinned symbols, exchange/session filters | A symbol search layer is usually app-level |
| Crosshair | Crosshair, coordinates, OHLC tooltip, legend, value labels, magnet/attachment | Built by most charting libraries |
| Input | Mouse, touch/pen, keyboard shortcuts, fullscreen, minimize/maximize, mobile layout | Accessibility and touch behavior matter |
| Appearance | Light/dark themes, fonts, grid/background, locale/timezone, thousands separators | Theme/locale can be per chart or per app |
| Layouts | Saved layouts/templates, multi-chart layouts, resize panes, restore defaults | Persist per user/workspace |
| Output | Export image/CSV, print, snapshot/share link | Export can be canvas-based; CSV/print may need app work |

### 1.5 Platform and workflow features (not chart-pane features)

| Area | TradingView examples | Why it is not just KLineCharts |
|---|---|---|
| Watchlists/screener | Multi-symbol watchlists, screeners, alerts, watchlist layouts | Server-side data, persistence, notification, and user workflow |
| Alerts/notifications | Price/indicator alerts, mobile push, email/webhook | Needs backend rules, scheduler, delivery, and permissions |
| Replay | Bar replay, date range, speed control | Needs a deterministic historical data source and UI state |
| Order entry/paper trading | Paper/crypto/forex order panel, positions, fills, risk | Trading platform/workflow, not a chart library |
| Backtesting/strategy tester | Strategy ideas, broker/emulator, performance reports | Requires a strategy engine and data |
| Collaboration | Shared drawings/layouts, comments, publishing | Server-side persistence and auth |
| Data feed | Exchange/aggregator data, custom datafeeds, websockets, history/backfill | The chart library consumes data; the data layer is separate |

---

## 2. KLineCharts v10.1.1 — what the pane can do

KLineCharts is Apache-2.0 and is the chart library used by this build. Its built-in surface includes:

- **27 indicators**: AVP, AO, BIAS, BOLL, BRAR, BBI, CCI, CR, DMA, DMI, EMV, EMA, MTM, MA, MACD, OBV, PVT, PSY, ROC, RSI, SMA, KDJ, SAR, TRIX, VOL, VR, WR.
- **16 drawing overlays**: fibonacciLine, horizontalRayLine, horizontalSegment, horizontalStraightLine, parallelStraightLine, priceChannelLine, priceLine, rayLine, segment, straightLine, verticalRayLine, verticalSegment, verticalStraightLine, simpleAnnotation, simpleTag, brush.
- Multi-pane behavior through separate pane indicators; overlays on the candle pane.
- A data loader that supplies historical bars and live bar updates.
- `getConvertPictureUrl()` for canvas export (PNG/JPEG/BMP).
- `getIndicators()`, `createIndicator()`, `removeIndicator()`, `getOverlays()`, `createOverlay()`, `removeOverlay()`.
- Styles/themes, resize, symbol/period settings, crosshair/tooltip behavior, and touch/mouse interaction.

The paper build does **not** register custom indicators or overlays. It uses the built-ins plus `simpleAnnotation` overlays for paper/pool markers.

---

## 3. Paper-desk implementation matrix

Status key: **Implemented** = present in the build; **Partial** = a reduced version or a platform-level stub; **Not built** = not present; **Platform** = belongs to the broader desk/trading platform, not the chart pane.

| TradingView area / feature | Paper-desk status | Where / notes |
|---|---|---|
| Candlestick OHLCV chart | Implemented | `OpenChartsPlot` maps `/api/candles` rows to KLineCharts bars; volume is included. |
| Volume pane | Implemented | `VOL:pane` is on by default; users can toggle it. |
| MA/EMA/Bollinger/SAR overlays | Implemented | Available in the Indicators list; MA/EMA/BOLL/SAR are overlays on the price pane. |
| MACD/RSI and other oscillator panes | Implemented | All 27 built-ins are exposed; pane/overlay classification is in `PANE_INDICATORS`. Default MA/VOL; users can add RSI/MACD/etc. |
| Indicator on/off | Implemented | Checkbox list; adding/removing updates the live chart. |
| Indicator settings (length/source/etc.) | Not built | The build toggles built-ins at their defaults. Per-instance settings would need KLineCharts indicator override UI and a settings schema. |
| Separate panes / pane resizing | Partial | Pane indicators are created by KLineCharts; the app does not expose a pane-manager or manual split/resize controls. |
| Price scale | Implemented | Price scale is default. |
| Market-cap/implied-supply scale | Implemented | `Market Cap` applies the quote's implied supply to historical prices; volume unchanged. It falls back to price when the quote is stale/missing. |
| Timeframes 1m/5m/15m/1h | Implemented | The chart toolbar switches intervals; the data endpoint is queried with the selected interval. |
| Other timeframes (4h/1D/1W/1M) | Not built | The current chart control offers 1/5/15/60. Adding more requires endpoint/data coverage verification. |
| Symbol/coin selection | Partial | A dropdown lists desk coins with known pools; no search, watchlist, exchange filter, or recent-pinned list. |
| Chart markers: pool trades | Implemented | Pool buy/sell counts are aggregated per candle/time and drawn as annotations. |
| Chart markers: paper decisions/fills | Implemented | Paper BUY/SELL events are drawn as annotations; marker mode can show both, pool only, paper only, or hide. |
| Crosshair, tooltip, coordinates | Implemented by KLineCharts | The library's crosshair/tooltip behavior is active in the chart host. |
| Drawing tools (16 overlays) | Implemented | The Drawings panel uses a left-side category rail (Lines, Channels, Fib, Shapes, Brush) and lists the 16 KLineCharts overlays; click/drag interactions are the library's. TradingView's Pitchfork/Gann families are not part of KLineCharts 10.1.1 and would need custom overlay registration. |
| Drawing undo | Implemented | `Undo drawing` removes the most recent non-marker overlay. It is a single-step undo, not a full undo/redo stack. |
| Drawing clear | Implemented | `Clear drawings` removes all non-marker overlays; paper markers are preserved. |
| Drawing persistence | Not built | Drawings live in memory for the chart session; they are not saved in local storage or the backend. |
| Drawing style/lock/z-order UI | Partial | The library supports style/lock properties; this build does not expose a drawing property panel. |
| Export chart image | Implemented | `Export PNG` calls `getConvertPictureUrl(true, "png", background)` and downloads a file. |
| Export CSV / print / snapshot share | Not built | Not implemented in the chart pane. |
| Layout save/load | Implemented (local) | `Save layout`/`Load layout` store indicator list, marker mode, scale, and height per symbol/interval in `localStorage`. |
| Layout templates/multi-chart layouts | Not built | One chart per desk view; no backend templates or multi-chart layout manager. |
| Chart height resize | Implemented | Drag the grip or use the pane-size controls; height is persisted separately in `localStorage`. |
| Fullscreen | Not built | The chart can be resized but not put into fullscreen. |
| Keyboard shortcuts | Partial | The chart height grip supports arrow/Home/End keys; KLineCharts has its own input/shortcut behavior, but the app does not document a full shortcut map. |
| Mobile/touch | Partial | KLineCharts supports touch; the app is responsive, but the drawing/tool panel has not been extensively mobile-tested. |
| Light/dark theme | Implemented | The app theme is passed to KLineCharts styles; the chart background/text follows it. |
| Real-time updates | Partial | The desk polls the chart endpoint and pushes new/last bars; no websocket or server-side delta stream. Rolling history replacement uses `applyNewData`; same-length tail updates use the live-bar callback. |
| Historical pagination/backfill | Not built | The chart receives the backend's current candle window; infinite scroll/backfill is not implemented. |
| Data table / OHLCV inspection | Implemented | The OHLCV details panel shows the last 20 candles with UTC time and raw prices/volume. |
| Data window / export full history | Partial | The table is a last-20 inspector, not a full export. |
| Alerts (price/indicator) | Not built / Platform | Chart alerts would need a backend rule engine, notification delivery, and permissions; not implemented here. |
| Replay | Not built / Platform | Replay needs a deterministic historical source and playback state; not implemented. |
| Screener | Not built / Platform | The coin feed has filters/search, but it is not a chart screener and does not drive chart alerts/replay. |
| Paper order entry from chart | Not built / Platform | The paper desk has its own trading workflow; the chart is observational. |
| Backtesting/strategy tester | Not built / Platform | Not part of this chart pane. |
| Pattern recognition / technical ranking | Not built | The desk has research/scoring elsewhere, but the chart does not run pattern recognition. |
| Volume profile / order book / depth | Not built | These need market-depth/profile data sources not present in this chart feed. |
| Custom indicators/overlays | Partial / extension point | KLineCharts supports `registerIndicator`/`registerOverlay`; this build does not register custom studies. |
| Symbol comparison / multi-symbol pane | Not built | The chart shows one coin/pool at a time. |
| Market status/extended hours | Not built | The app uses the desk's data freshness/stale states; no exchange calendar/session rendering. |
| Saved server-side layouts/collaboration | Not built / Platform | Local layouts only; no server persistence or sharing. |

---

## 4. Gaps and why

The chart pane is deliberately separated from the trading platform:

1. **KLineCharts is a chart pane, not a trading platform.** It gives OHLCV rendering, indicators, drawings, panes, and canvas export. Watchlists, alert rules, replay, screeners, order entry, backtesting, server-side layouts, and notifications need app/backend work and data/permission models.
2. **Some TradingView study types are not in KLineCharts' built-in 27.** For example, the build does not include a separate ATR/ADX/Stochastic study even though TradingView catalogues them. KLineCharts can register custom indicators/overlays, but that is a code/extension task, not a checkbox.
3. **Some chart types are not selected in this build.** The paper chart is candlestick-first. Adding Heikin Ashi/Renko/Kagi/Point & Figure would require choosing the library's chart-type support and a data/calculation path; it is not a simple toggle in the current control set.
4. **Alerts/replay/screener are platform features.** They need reliable historical data, a scheduler, user-owned rules, and delivery. The chart library can render state, but it should not own the trading/notification workflow.
5. **The desk's data is DEX/paper-specific.** Candles come from the paper engine/GeckoTerminal-style pool data; trades include pool swaps and paper decisions. A generic exchange datafeed or TradingView datafeed adapter would need symbol/pool mapping and a contract for pool/paper markers.

### Suggested next steps, in order

1. Add indicator settings/override UI for the most-used studies (MA/EMA/BOLL/MACD/RSI/VOL), persisted in the local layout.
2. Add drawing properties (lock/visible/colour/line width) and a proper undo/redo stack; persist drawings per symbol/interval if required.
3. Add server-side layout storage and multi-chart layouts if the desk needs shared workspaces.
4. Add a price-alert rule API and notification delivery if alerts are required; keep them out of the chart pane.
5. Add replay only if a deterministic candle history endpoint and playback controls are provided.
6. Evaluate a commercial charting library only if the product genuinely needs TradingView's full indicator/drawing/screener/order-entry surface; the open-source pane cannot replace that platform surface.

---

## 5. Data flow and implementation notes

- The frontend is a static React UMD build (`public/dashboard.js`, `public/dashboard.css`) served by the desk's static host. `scripts/build.mjs` copies `public/` to `dist/`, copies React/React DOM/KLineCharts UMD bundles and licenses, and writes `dist/runtime-config.js` with the public API origin.
- The chart component receives `candles` from `/api/candles` (interval-selected), plus `events` (paper decisions/fills) and `detail.trades` (pool swaps) from the desk's market detail payload.
- `klineCandles()` converts the backend's `[time, open, high, low, close, volume]` rows into KLineCharts millisecond timestamps and applies the market-cap factor when requested.
- `klineMarkers()` aggregates pool trades by time/side and maps paper events to annotations; markers use `simpleAnnotation` overlays with `groupId: "paper-markers"` so drawing clear/undo preserves them.
- The chart initializes with the selected symbol/interval/scale, sets the data loader, applies indicators/markers, and observes resize. Data changes replace the series when the length/first bar changes and push only the last bar for a same-length tail update.
- The build uses KLineCharts 10.1.1 (Apache-2.0), React/React DOM 18.3.1 (MIT), and the existing OpenUI/components assets. License/attribution files live in `public/vendor/` and are copied to `dist/vendor/`.

### Local build/test

```bash
cd overnight-desk-web
API_ORIGIN=https://api-paper-overnight-desk.arc-solis.com npm run build
node --check public/dashboard.js
```

The component smoke test used a static page with 120 aligned 5-minute candles, 24 pool trades, and two paper events. Verified in a browser:

- 27 indicator options; all 27 can be added; overlay/pane grouping is correct.
- MA/VOL default; adding/removing indicators updates `getIndicators()`.
- 26 paper markers render with correct text/points.
- Export PNG, undo last drawing, clear drawings, and save/load layout all work without console errors.
- Clearing drawings leaves the 26 paper markers intact.

### Deployment notes

The build is static; deploy `dist/` behind the desk's HTTPS host and set `API_ORIGIN` at build time to the HTTPS API origin. Keep the KLineCharts/React license files with the build. If the API origin changes, rebuild; it is embedded in `runtime-config.js`.

### License/attribution

KLineCharts is Apache-2.0 and includes TradingView Lightweight Charts attribution; the build ships `klinecharts-LICENSE.txt`, `klinecharts-NOTICE.txt`, and `klinecharts-notices.txt`. React/React DOM are MIT. Keep the notices linked from the chart legend (the build links `/vendor/klinecharts-notices.txt`).