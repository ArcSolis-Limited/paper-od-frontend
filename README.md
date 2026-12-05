# Overnight Desk Web

React dashboard for the Overnight Desk paper-trading service. The browser calls the existing HTTPS EC2 API. The desk password stays in page memory and is cleared on sign-out.

Set the public `API_ORIGIN` environment variable to the HTTPS origin of the EC2 API. Then build with `npm ci && npm run build`. The build emits the origin in `dist/runtime-config.js`; treat it as public and keep credentials on EC2. Amplify Gen 3 serves `dist/`. Add the deployed frontend origin to the backend proxy's CORS allowlist. The frontend has no cloud credentials and never reads Secrets Manager.
