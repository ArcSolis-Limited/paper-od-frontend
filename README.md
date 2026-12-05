# Overnight Desk Web

React dashboard for the Overnight Desk paper-trading service. The browser calls the existing HTTPS EC2 API. The desk password stays in page memory and is cleared on sign-out.

Build with `npm ci && npm run build`. Amplify Gen 3 serves `dist/`. Add the deployed frontend origin to the backend proxy's CORS allowlist. The frontend has no cloud credentials and never reads Secrets Manager.
