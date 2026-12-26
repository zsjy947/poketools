#!/usr/bin/env node
/* 旧内核 API 门禁：扫描 web/src 中高于安卓下限 Chromium 83 的运行时内建 API。
 * 构建目标 es2020 只降级语法、不注入 polyfill（见 vite.config.ts），旧 WebView
 * （AOSP 镜像 Chromium 83，见 USER-MANUAL「兼容性」）上多出的内建是 undefined，
 * 调用即 TypeError——这类问题语法层构建挡不住，只能靠这里静态拦截。
 * 命中即非零退出；并入 npm run lint。清单按需增补（名称 → 实际进入 Chrome 的版本）。 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/* 测试文件跑在 Node 22（vitest），不进安卓 WebView 包，不在门禁范围 */
const SKIP = /(\.test|\.spec)\.(ts|tsx)$/;

const PATTERNS = [
  { re: /\.replaceAll\(/, name: "String.prototype.replaceAll", since: 85 },
  { re: /\.at\(/, name: "Array/String.prototype.at", since: 92 },
  { re: /Object\.hasOwn\(/, name: "Object.hasOwn", since: 93 },
  { re: /\.findLast(Index)?\(/, name: "Array.prototype.findLast(/Index)", since: 97 },
  { re: /\bstructuredClone\(/, name: "structuredClone", since: 98 },
  { re: /\.(toSorted|toReversed|toSpliced|with)\(/, name: "change-array-by-copy", since: 110 },
  { re: /\b(Object|Map)\.groupBy\(/, name: "Object/Map.groupBy", since: 117 },
];

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (!SKIP.test(entry.name) && /\.(ts|tsx)$/.test(entry.name)) yield p;
  }
}

const hits = [];
for (const file of walk(SRC)) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const { re, name, since } of PATTERNS) {
      if (re.test(line)) {
        hits.push(`${file}:${i + 1}  ${name}（Chrome ≥${since}，超下限 83）\n    ${line.trim()}`);
      }
    }
  });
}

if (hits.length > 0) {
  console.error(`check-legacy-apis：命中 ${hits.length} 处高于 Chromium 83 的内建 API：\n`);
  for (const h of hits) console.error(h + "\n");
  console.error(
    "改用下限内等价 API（如 replaceAll → split/join），或经评估后在 PATTERNS 备注豁免。",
  );
  process.exit(1);
}
console.log(`check-legacy-apis：0 命中（${PATTERNS.length} 类 API × ${SRC}）`);
