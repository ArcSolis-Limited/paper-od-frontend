import { cp, rm, writeFile, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const configuredOrigin = process.env.API_ORIGIN;
const api = configuredOrigin && new URL(configuredOrigin);
if (!api || api.protocol !== "https:" || ![api.origin, api.origin + "/"].includes(configuredOrigin)) {
  throw new Error("API_ORIGIN must be an HTTPS origin with no path, credentials, query, or fragment.");
}
await rm("dist", { recursive: true, force: true });
await cp("public", "dist", { recursive: true });
const buildVersion = process.env.BUILD_VERSION || (() => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  try {
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
    if (sha) return `${date}a${sha}`;
  } catch { /* Source tarballs may not include git metadata. */ }
  return `${date}a`;
})();
const index = await readFile("dist/index.html", "utf8");
if (!index.includes("__BUILD_VERSION__")) throw new Error("public/index.html is missing the __BUILD_VERSION__ placeholder");
await writeFile("dist/index.html", index.replaceAll("__BUILD_VERSION__", buildVersion));

// Build runtime config with API origin and trade stream URLs
const config = {
  apiOrigin: api.origin,
  evmTradeStreamUrl: process.env.EVM_TRADE_STREAM_URL || "wss://api-paper-overnight-desk.arc-solis.com/trades/evm",
  solanaTradeStreamUrl: process.env.SOLANA_TRADE_STREAM_URL || "wss://api-paper-overnight-desk.arc-solis.com/trades",
};
await writeFile("dist/runtime-config.js",
  `window.overnightDeskConfig = Object.freeze(${JSON.stringify(config)});\n`);

for (const name of ["react", "react-dom"]) {
  await cp(`node_modules/${name}/umd/${name}.production.min.js`, `dist/vendor/${name}.js`);
  await cp(`node_modules/${name}/LICENSE`, `dist/vendor/${name}-LICENSE.txt`);
}
}
