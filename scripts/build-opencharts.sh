#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
revision=51cc2476df44a7e2a9dedbdcabf13be03d92ae40
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git -C "$work" init --quiet
git -C "$work" fetch --quiet --depth 1 https://github.com/dylanpersonguy/OpenCharts.git "$revision"
git -C "$work" checkout --quiet --detach FETCH_HEAD
git -C "$work" apply "$root/scripts/opencharts-panel.patch"
cp "$root/scripts/opencharts-panel.tsx" "$work/desk-panel.tsx"

cd "$work"
npm ci --ignore-scripts --no-audit --no-fund
node scripts/build-lib-css.mjs
node --input-type=module <<'JS'
import {build} from "vite";
import react from "@vitejs/plugin-react";
import {resolve} from "node:path";
await build({
  configFile: false,
  define: {"process.env.NODE_ENV": JSON.stringify("production")},
  plugins: [react()],
  resolve: {alias: {"@": resolve("src"), "@propsim/types": resolve("src/vendor/types.ts")}},
  build: {lib: {entry: "desk-panel.tsx", name: "OvernightOpenCharts", formats: ["iife"], fileName: () => "opencharts.js"}},
});
JS

destination="$root/public/vendor"
mkdir -p "$destination"
cp dist/opencharts.js "$destination/opencharts.js"
cp dist-lib/style.css "$destination/opencharts.css"
{
  printf 'OpenCharts upstream revision: %s\n\n' "$revision"
  cat LICENSE NOTICE node_modules/lightweight-charts/LICENSE node_modules/react/LICENSE node_modules/react-dom/LICENSE
} > "$destination/opencharts-notices.txt"
