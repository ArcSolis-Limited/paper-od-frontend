import { cp, rm, writeFile } from "node:fs/promises";
const configuredOrigin = process.env.API_ORIGIN;
const api = configuredOrigin && new URL(configuredOrigin);
if (!api || api.protocol !== "https:" || ![api.origin, api.origin + "/"].includes(configuredOrigin)) {
  throw new Error("API_ORIGIN must be an HTTPS origin with no path, credentials, query, or fragment.");
}
await rm("dist", { recursive: true, force: true });
await cp("public", "dist", { recursive: true });
await writeFile("dist/runtime-config.js",
  `window.overnightDeskConfig = Object.freeze(${JSON.stringify({ apiOrigin: api.origin })});\n`);
for (const name of ["react", "react-dom"]) {
  await cp(`node_modules/${name}/umd/${name}.production.min.js`, `dist/vendor/${name}.js`);
  await cp(`node_modules/${name}/LICENSE`, `dist/vendor/${name}-LICENSE.txt`);
}
await cp("node_modules/klinecharts/dist/umd/klinecharts.min.js", "dist/vendor/klinecharts.js");
await cp("node_modules/klinecharts/LICENSE", "dist/vendor/klinecharts-LICENSE.txt");
await cp("node_modules/klinecharts/NOTICE", "dist/vendor/klinecharts-NOTICE.txt");
