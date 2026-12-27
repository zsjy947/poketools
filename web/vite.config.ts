import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const LITE_PRUNE_SPRITE_DIRS = ["ani", "ani-back", "ani-shiny"] as const;

/**
 * 桌面瘦身构包插件：当环境变量 POKETOOLS_LITE_SPRITES=1 时，在构建收尾阶段剔除
 * dist/sprites/{ani,ani-back,ani-shiny} 动画 GIF 目录（~433 MB），
 * 运行时由 battle/sprites.ts 候选链自动回退至 sprites/dex 静态图（与安卓端口径一致）。
 */
function liteSpritesPlugin(): Plugin {
  let outDir = "dist";
  return {
    name: "poketools-lite-sprites",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (process.env.POKETOOLS_LITE_SPRITES !== "1") return;
      const spritesDir = path.join(outDir, "sprites");
      for (const dir of LITE_PRUNE_SPRITE_DIRS) {
        const target = path.join(spritesDir, dir);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
      }
    },
  };
}

// Tauri 2 推荐配置：固定端口（devUrl 与 tauri.conf.json 对齐）、相对基址便于 WebView 打包
export default defineConfig({
  plugins: [react(), liteSpritesPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    // es2020：安卓老 WebView 兼容下限（AOSP 镜像 Chromium 83 不支持 ??= 等 ES2021 语法，
    // 2026-11-03 实机冒烟修正）；桌面 WebView2 常青内核向后兼容，无回退代价
    target: "es2020",
  },
  test: {
    coverage: {
      // 口径：自研可单测核心（引擎适配/数据/队伍/演出/精灵）；UI=浏览器实测、vendor=上游引擎、scripts=构建工具
      include: [
        "src/engine-adapter/{index,session,parse}.ts",
        "src/data/**/*.ts",
        "src/team/**/*.ts",
        "src/battle/**/*.ts",
      ],
    },
  },
});
