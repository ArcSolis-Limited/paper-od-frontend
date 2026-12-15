# Overnight Desk Web

React dashboard for the Overnight Desk paper-trading service. The browser calls the existing HTTPS EC2 API. The desk password stays in page memory and is cleared on sign-out.

Set the public `API_ORIGIN` environment variable to the HTTPS origin of the EC2 API. Then build with `npm ci && npm run build`. The build emits the origin in `dist/runtime-config.js`; treat it as public and keep credentials on EC2. Amplify Gen 3 serves `dist/`. Add the deployed frontend origin to the backend proxy's CORS allowlist. The frontend has no cloud credentials and never reads Secrets Manager.

## Paper chart

The trading chart uses KLineCharts 10.1.1 (Apache-2.0) instead of the previous OpenCharts bundle. It includes candlesticks, a volume pane, all 27 built-in indicators, pool/paper trade markers, price/market-cap scales, 16 drawing overlays, single-step drawing undo, PNG export, and local layout save/load. See [`docs/tradingview-advanced-chart-features.md`](docs/tradingview-advanced-chart-features.md) for the TradingView feature study, the implementation matrix, gaps, and the test/deploy notes.

The desk chat renderer (`openui-bundle.min.js`) is loaded lazily when the chat first renders, so the chart/login shell does not wait on that 3.2 MB asset. The OpenUI stylesheet still loads normally.

## Deploy (paper)

Build with `API_ORIGIN=https://api-paper-overnight-desk.arc-solis.com npm run build`. The paper build is served from `/var/www/overnight-desk-paper` behind Caddy on the paper `t4g.small` instance; `paper-overnight-desk.arc-solis.com` is an A record to that instance, while `api-paper-overnight-desk.arc-solis.com` remains the HTTPS API. Keep the old Caddyfile backup before changing it; the paper site serves `dist/` and proxies `/api/*` to the local Python backend with the desk basic-auth credential. After replacing large vendor files on the instance, verify with `curl -I` and a browser load; Caddy serves the current file. The legacy Amplify app may still exist, but the paper URL now points at the EC2 build.
