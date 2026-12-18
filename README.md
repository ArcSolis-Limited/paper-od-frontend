# Overnight Desk Web

React dashboard for the Overnight Desk paper-trading service. The browser calls the existing HTTPS EC2 API. The desk password stays in page memory and is cleared on sign-out.

Set the public `API_ORIGIN` environment variable to the HTTPS origin of the EC2 API. Then build with `npm ci && npm run build`. The build emits the origin in `dist/runtime-config.js`; treat it as public and keep credentials on EC2. Amplify Gen 2 serves `dist/`. Add the deployed frontend origin to the backend proxy's CORS allowlist. The frontend has no cloud credentials and never reads Secrets Manager.

## Paper chart

The trading chart uses TradingView Advanced Charts (Charting Library v33.1.0) with a custom datafeed for the desk's GeckoTerminal/paper candles. It uses TradingView's built-in studies, drawing tools, symbol/interval controls, and realtime bar subscription. The app-level KLineCharts pane and its drawing/indicator toolbar were removed; the chart is read-only and does not feed order or risk logic. See [`docs/tradingview-advanced-chart-features.md`](docs/tradingview-advanced-chart-features.md) for the feature study and gaps; that document remains a historical KLineCharts reference.

The desk chat renderer (`openui-bundle.min.js`) is loaded lazily when the chat first renders, so the chart/login shell does not wait on that 3.2 MB asset. The OpenUI stylesheet still loads normally.

## Deploy (Amplify Gen 2)

The GitHub Actions workflow deploys `main` to Amplify app `overnight-desk-web` (Gen 2, `WEB_COMPUTE`). Branch `main` is production; the workflow builds with `API_ORIGIN=https://api-paper-overnight-desk.arc-solis.com`, zips the contents of `dist/`, and uploads the build through Amplify's deployment API. GitHub pushes to `main` trigger the workflow. The build script requires `API_ORIGIN` (not `VITE_*`) and embeds it in `dist/runtime-config.js`. The custom domain is **https://paperod.arc-solis.com/** (Amplify custom domain, Route53 alias to the app CloudFront distribution). The branch URL `https://main.d2l3u8p6h2yzt5.amplifyapp.com/` also works; the app default domain may return 404 for a manually deployed branch. The old EC2 paper host may still serve a previous build; the Amplify app is the current frontend.
