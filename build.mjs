import { build } from "esbuild";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { demo, csv } from "./src/data.js";
const bundle = async (entry, define = {}) =>
  (
    await build({
      entryPoints: [entry],
      write: false,
      bundle: true,
      minify: true,
      format: "iife",
      target: "es2020",
      legalComments: "inline",
      define,
    })
  ).outputFiles[0].text;
const worker = await bundle("src/worker.js");
const main = await bundle("src/app.jsx", {
  WORKER_JS: JSON.stringify(worker),
  "process.env.NODE_ENV": '"production"',
});
mkdirSync("docs", { recursive: true });
writeFileSync(
  "docs/index.html",
  `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Statloom · 数据分析工作台</title><style>${readFileSync("src/style.css", "utf8")}</style></head><body><div id="root"></div><script>${main.replaceAll("</script", "<\\/script")}</script></body></html>`,
);
writeFileSync("docs/电商用户行为.csv", csv(demo()));
