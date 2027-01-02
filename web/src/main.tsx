/* 应用入口：样式装载顺序 = 统一壳 → 基础 UI 原语 → 组件库（pkt- 前缀类名避撞）；
 * 对战分区样式 battle.css 随分区 chunk 加载（battle/BattleApp.tsx 顶部引入）。 */
import "./app/styles.css";
import "./components/ui/ui.css";
/* poketools 组件库样式（自 Vue css/ 迁移 + React 控件替代层） */
import "./components/base.css";
import "./components/dex.css";
import "./components/features.css";
import "./components/calc.css";
import "./components/widgets.css";
import "./components/mobile.css";
/* 手机原生布局层（mx-，useIsMobile 分支渲染的 DOM 专属样式） */
import "./components/mobile-native.css";
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { closeTopOverlay } from "./components/dialog";
import { ToastHost } from "./components/toast";
import { warmCalcMeta } from "./pages/calc/model";

/* 安卓返回键钩子（MainActivity.onBackPressed 经 evaluateJavascript 调用）：
 * 有打开弹层先关弹层（true=已消费），否则交壳继续 WebView 后退 / 退出。
 * 协同栈见 components/dialog.tsx（Modal / MxSheet 打开时入栈）。 */
window.__onBackPressed = closeTopOverlay;

/* 计算器 meta 预热（U10 常驻缓存：应用启动即装载） */
warmCalcMeta();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <ToastHost />
  </React.StrictMode>,
);
