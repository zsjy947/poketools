import "./battle.css";
import { Component, useEffect } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { navigate, parseHash } from "../lib/router";
import { useBackHandler } from "../components/dialog";
import { useWorkspace } from "../state/workspace";
import { FORMAT_CATALOG } from "../data/formats";
import { toast } from "../components/toast";
import { BATTLE_SETTINGS_EVENT, DATA_BACKUP_EVENT, storage } from "./storage";
import { useApp, hydrateTeams } from "./store";
import { HomePage } from "./pages/HomePage";
import { TeamBuilderPage } from "./pages/TeamBuilderPage";
import { PreviewPage } from "./pages/PreviewPage";
import { BattleView } from "./BattleView";
import { RecordsPage } from "./pages/RecordsPage";
import { ReplayPage } from "./pages/ReplayPage";
import { SettingsPage } from "./pages/SettingsPage";

/** 渲染异常兜底：显示错误信息而非整树卸载白屏（错误详情进 console 便于排查） */
export class BattleErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[UI 渲染异常]", error, info.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="page" style={{ padding: 24 }}>
          <h1>页面渲染出错</h1>
          <p className="muted">{String(this.state.error?.message ?? this.state.error)}</p>
          <button
            className="primary"
            onClick={() => {
              this.setState({ error: null });
              useApp.getState().go("home");
            }}
          >
            返回主页
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * 模拟对战区（统一壳的一个分区）：页面流 = 赛制选择 → 队伍编辑 → 预览上阵 → 对战 → 记录/设置。
 * 全中文界面；阵营 A 蓝系 / 阵营 B 红系（对战页防误操作配色）。
 * 内部页面切换由 zustand store 驱动（不入 hash 路由）；对外入口 = 统一壳 #/battle。
 */
export function BattleApp(): JSX.Element {
  const page = useApp((s) => s.page);
  const go = useApp((s) => s.go);
  const session = useApp((s) => s.session);
  const format = useApp((s) => s.format);
  const pendingBattleNav = useWorkspace((s) => s.pendingBattleNav);
  const pendingBattleDraft = useWorkspace((s) => s.pendingBattleDraft);

  useEffect(() => {
    hydrateTeams();
    useApp.getState().loadRecords();
  }, []);

  // 同步当前对战进行中状态到全局壳（驱动侧栏 .sb-live-dot）
  useEffect(() => {
    useWorkspace.getState().setBattleActive(Boolean(session));
    return () => {
      useWorkspace.getState().setBattleActive(false);
    };
  }, [session]);

  // 响应全局设置页的实时修改与备份恢复/重置事件
  useEffect(() => {
    const onSettingsChanged = () => {
      useApp.setState({ settings: storage.loadSettings() });
    };
    const onDataChanged = () => {
      useApp.setState({ settings: storage.loadSettings() });
      hydrateTeams();
      useApp.getState().loadRecords();
    };
    window.addEventListener(BATTLE_SETTINGS_EVENT, onSettingsChanged);
    window.addEventListener(DATA_BACKUP_EVENT, onDataChanged);
    return () => {
      window.removeEventListener(BATTLE_SETTINGS_EVENT, onSettingsChanged);
      window.removeEventListener(DATA_BACKUP_EVENT, onDataChanged);
    };
  }, []);

  // 响应工作区跨页跳转指令（回放 / 继续对战 / 队伍编辑）
  useEffect(() => {
    if (!pendingBattleNav) return;
    const nav = pendingBattleNav;
    useWorkspace.getState().setPendingBattleNav(null);
    const app = useApp.getState();
    if (nav.page === "replay") {
      app.loadRecords();
      const rec = useApp.getState().records.find((r) => r.id === nav.recordId);
      if (rec) {
        app.openReplay(rec);
      } else {
        toast("未找到对应对局记录，可能已被删除", "warning");
      }
      return;
    }
    if (nav.page === "battle") {
      if (app.session) {
        app.go("battle");
      } else {
        toast("当前没有进行中的对局", "warning");
      }
      return;
    }
    if (nav.page === "team") {
      if (!app.format && FORMAT_CATALOG[0]) {
        app.setFormat(FORMAT_CATALOG[0]);
      }
      app.go("team");
    }
  }, [pendingBattleNav]);

  // 收到详情页发来的入队草稿时确保已选默认赛制并切到队伍编辑页
  useEffect(() => {
    if (!pendingBattleDraft) return;
    const app = useApp.getState();
    if (!app.format && FORMAT_CATALOG[0]) {
      app.setFormat(FORMAT_CATALOG[0]);
    }
    app.go("team");
  }, [pendingBattleDraft]);

  /* 安卓返回键协同：仅在 #/battle 激活且无上层弹层时，将对战子页逐级回退至对战主页 */
  useBackHandler(() => {
    if (parseHash(location.hash).name !== "battle") return false;
    return useApp.getState().stepBack();
  });

  const FLOW: Array<{ id: typeof page; step: string; label: string; live?: boolean }> = [
    { id: "home", step: "1", label: "赛制选择" },
    { id: "team", step: "2", label: "队伍编辑" },
    { id: "preview", step: "3", label: "上阵预览" },
    ...(session ? [{ id: "battle" as const, step: "4", label: "对战中", live: true }] : []),
  ];
  const UTILS: Array<{ id: typeof page; label: string }> = [
    { id: "records", label: "对局记录" },
    { id: "settings", label: "设置" },
  ];

  return (
    <div className="battle-section">
      <div className="section-nav battle-flow-nav">
        <div className="flow-steps" role="navigation" aria-label="对战流程">
          {FLOW.map((n, idx) => (
            <button
              key={n.id}
              className={
                "flow-step-btn" + (page === n.id ? " on" : "") + (n.live ? " is-live" : "")
              }
              onClick={() => go(n.id)}
            >
              <span className="flow-step-num">{n.step}</span>
              <span>{n.label}</span>
              {idx < FLOW.length - 1 && (
                <span className="flow-sep" aria-hidden="true">
                  ›
                </span>
              )}
            </button>
          ))}
        </div>
        {format && page !== "home" && (
          <span className="nav-format-tag" title={format.name}>
            {format.zhName}
          </span>
        )}
        <div className="grow" />
        <div className="flow-utils">
          {UTILS.map((n) => (
            <button
              key={n.id}
              className={page === n.id || (n.id === "records" && page === "replay") ? "on" : ""}
              onClick={() => {
                if (n.id === "settings") {
                  navigate("#/settings?tab=battle");
                  return;
                }
                go(n.id);
              }}
            >
              {n.label}
            </button>
          ))}
        </div>
      </div>
      <BattleErrorBoundary>
        {page === "home" && <HomePage />}
        {page === "team" && <TeamBuilderPage />}
        {page === "preview" && <PreviewPage />}
        {page === "battle" && <BattleView />}
        {page === "records" && <RecordsPage />}
        {page === "replay" && <ReplayPage />}
        {page === "settings" && <SettingsPage />}
      </BattleErrorBoundary>
    </div>
  );
}
