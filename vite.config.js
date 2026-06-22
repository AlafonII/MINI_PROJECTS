import { defineConfig } from "vite";
import { readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));

// one rollup input per page: the landing index.html + each project folder's.
const input = { index: resolve(root, "index.html") };
for (const e of readdirSync(root, { withFileTypes: true })) {
  if (!e.isDirectory()) continue;
  if (e.name.startsWith("_") || e.name.startsWith(".") || e.name === "node_modules") continue;
  const html = resolve(root, e.name, "index.html");
  if (existsSync(html)) input[e.name] = html;
}

export default defineConfig({
  base: "./",
  build: { rollupOptions: { input }, chunkSizeWarningLimit: 4000 },
});
