import { cp, rm } from "node:fs/promises";
await rm("dist", { recursive: true, force: true });
await cp("public", "dist", { recursive: true });
for (const name of ["react", "react-dom"]) {
  await cp(`node_modules/${name}/umd/${name}.production.min.js`, `dist/vendor/${name}.js`);
  await cp(`node_modules/${name}/LICENSE`, `dist/vendor/${name}-LICENSE.txt`);
}
