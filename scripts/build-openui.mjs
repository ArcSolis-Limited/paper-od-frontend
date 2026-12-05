import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const destination = join(root, "public", "vendor");
const bundlePackage = require.resolve("@openuidev/browser-bundle/package.json");
const bundleRoot = dirname(bundlePackage);

await mkdir(destination, { recursive: true });
await copyFile(join(bundleRoot, "dist", "openui-bundle.min.js"), join(destination, "openui-bundle.min.js"));
await copyFile(join(bundleRoot, "dist", "openui-styles.css"), join(destination, "openui-styles.css"));

