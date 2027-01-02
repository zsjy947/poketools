import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseHash, routeQuery, useHash, navigate, type Route } from "../lib/router";
// battle 分区懒加载（RM-13）：供应商化引擎 ~12MB 只在对战首入时拉取，图鉴/计算器首屏不背；
// chunk 加载失败由根级 BattleSectionBoundary 兜底（F-02）
import { BattleSectionBoundary } from "./ErrorBoundary";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { GameIcons, MonoIcon } from "../components/badges";
import { FEATURES, loadGames, type GameRow } from "../components/games";
import { Drawer } from "../components/ui";
import { UnifiedHomePage } from "../pages/UnifiedHomePage";
import { GamesPage } from "../pages/GamesPage";
import { GameSection } from "../pages/GameSection";
import { DetailPage } from "../pages/DetailPage";
import { NationalDexPage } from "../pages/NationalDexPage";
import { NationalDetailPage } from "../pages/NationalDetailPage";
import { CalcPage } from "../pages/CalcPage";
import { usePkt } from "../state/game";
import { stateCounts } from "../state/user";
import { applyDocumentTheme, resolveThemeMode, useWorkspace } from "../state/workspace";

const CommandPalette = lazy(() =>
  import("../components/CommandPalette").then((m) => ({ default: m.CommandPalette })),
);
const GlobalSettingsPage = lazy(() =>
  import("../pages/GlobalSettingsPage").then((m) => ({ default: m.GlobalSettingsPage })),
);

/**
 * 统一壳：hash 路由分区（#/home #/games #/game/:id/:feature #/national #/pokemon/:id #/calc #/battle #/settings）。
 * 桌面为可折叠侧栏 + 48px 顶栏工作台；移动端为顶栏菜单抽屉 + 常驻底部 4-Tab。
 * 模拟对战与计算器分区首次进入后保持挂载（隐藏不卸载），队伍/meta 状态跨分区保留。
 */
export function App(): JSX.Element {
  const hash = useHash();
  const route = useMemo(() => parseHash(hash), [hash]);
  const rawQuery = useMemo(() => routeQuery(hash), [hash]);
  const lastGame = usePkt((s) => s.gameId);

  const themeMode = useWorkspace((s) => s.themeMode);
  const followGameTheme = useWorkspace((s) => s.followGameTheme);
  const sidebarCollapsed = useWorkspace((s) => s.sidebarCollapsed);
  const autoCollapseInBattle = useWorkspace((s) => s.autoCollapseInBattle);
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);
  const setSidebarCollapsed = useWorkspace((s) => s.setSidebarCollapsed);
  const toggleSidebar = useWorkspace((s) => s.toggleSidebar);
  const toggleLightDark = useWorkspace((s) => s.toggleLightDark);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [drawerGames, setDrawerGames] = useState<GameRow[]>([]);
  const [drawerCounts, setDrawerCounts] = useState<Record<string, number>>(() => stateCounts());

  // battle / calc 分区 keep-alive；palette 首次打开后保留挂载以免二次唤起闪烁
  const visited = useRef({ battle: false, calc: false, palette: false });
  if (route.name === "battle") visited.current.battle = true;
  if (route.name === "calc") visited.current.calc = true;
  if (paletteOpen) visited.current.palette = true;

  // 当前强调色游戏上下文
  const activeGameId =
    route.name === "game"
      ? route.gameId
      : route.name === "pokemon" && !rawQuery.get("national")
        ? rawQuery.get("game") || lastGame
        : "default";

  // 主题模式与版本色同步至 <html data-mode data-game>
  useEffect(() => {
    applyDocumentTheme(themeMode, activeGameId, followGameTheme);
  }, [themeMode, activeGameId, followGameTheme]);

  // 系统深浅色跟随监听（兼容 Chromium 83：addEventListener 缺失时回退 addListener）
  useEffect(() => {
    if (
      themeMode !== "system" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      applyDocumentTheme("system", activeGameId, followGameTheme);
    };
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, [themeMode, activeGameId, followGameTheme]);

  // 全局 Ctrl+K / Cmd+K 快速命令面板
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent): void => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 进入 #/battle 自动收起侧栏；离开时若期间未手动切换过则恢复原状态
  const prevRouteRef = useRef<Route["name"]>(route.name);
  const battleRestoreRef = useRef<boolean | null>(null);
  const battleManualToggledRef = useRef(false);

  useEffect(() => {
    const prev = prevRouteRef.current;
    prevRouteRef.current = route.name;

    if (prev !== "battle" && route.name === "battle") {
      if (autoCollapseInBattle) {
        const current = useWorkspace.getState().sidebarCollapsed;
        battleRestoreRef.current = current;
        battleManualToggledRef.current = false;
        if (!current) setSidebarCollapsed(true);
      } else {
        battleRestoreRef.current = null;
        battleManualToggledRef.current = false;
      }
    } else if (prev === "battle" && route.name !== "battle") {
      if (battleRestoreRef.current !== null && !battleManualToggledRef.current) {
        setSidebarCollapsed(battleRestoreRef.current);
      }
      battleRestoreRef.current = null;
      battleManualToggledRef.current = false;
    }
  }, [route.name, autoCollapseInBattle, setSidebarCollapsed]);

  const handleToggleSidebar = useCallback(() => {
    if (route.name === "battle" && battleRestoreRef.current !== null) {
      battleManualToggledRef.current = true;
    }
    toggleSidebar();
  }, [route.name, toggleSidebar]);

  // 移动端抽屉打开时加载游戏与最新收集进度
  useEffect(() => {
    if (!mobileMenuOpen) return;
    setDrawerCounts(stateCounts());
    let alive = true;
    loadGames()
      .then((list) => {
        if (alive) setDrawerGames(list);
      })
      .catch(() => {
        if (alive) setDrawerGames([]);
      });
    return () => {
      alive = false;
    };
  }, [mobileMenuOpen, dataVersionTick]);

  // 详情页 query：hash 未带 game 时回退最近游戏上下文（national 模式不带游戏，保持全量形态）
  const detailQuery = useMemo(() => {
    if (rawQuery.get("game") || rawQuery.get("national")) return rawQuery;
    const rest = hash.includes("?") ? "&" + hash.slice(hash.indexOf("?") + 1) : "";
    return new URLSearchParams(`game=${lastGame}${rest}`);
  }, [rawQuery, hash, lastGame]);

  const inGame = route.name === "game";
  const resolvedMode = resolveThemeMode(themeMode);

  const TABS = [
    {
      id: "games",
      label: "游戏",
      icon: "games",
      on:
        route.name === "games" ||
        route.name === "game" ||
        (route.name === "pokemon" && !rawQuery.get("national")),
    },
    {
      id: "national",
      label: "图鉴",
      icon: "dex",
      on:
        route.name === "national" || (route.name === "pokemon" && rawQuery.get("national") === "1"),
    },
    { id: "calc", label: "计算", icon: "calc", on: route.name === "calc" },
    { id: "battle", label: "对战", icon: "battle", on: route.name === "battle" },
  ];

  const effectiveGameId = activeGameId !== "default" ? activeGameId : lastGame;
  const currentDrawerGame = useMemo(() => {
    if (!drawerGames.length) return null;
    if (effectiveGameId) {
      const found = drawerGames.find((g) => g.id === effectiveGameId);
      if (found) return found;
    }
    return drawerGames[0] ?? null;
  }, [drawerGames, effectiveGameId]);

  const currentDrawerFeatures = useMemo(
    () =>
      (currentDrawerGame?.features ?? ["dex", "ev"])
        .map((k) => FEATURES[k])
        .filter((f): f is (typeof FEATURES)[string] => Boolean(f)),
    [currentDrawerGame],
  );

  const drawerGo = (href: string) => {
    setMobileMenuOpen(false);
    navigate(href);
  };

  return (
    <div className={"app-shell" + (inGame ? " in-game" : "")}>
      <Sidebar
        route={route}
        rawQuery={rawQuery}
        activeGameId={activeGameId}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
      />

      <div className="app-workspace">
        <Topbar
          route={route}
          rawQuery={rawQuery}
          activeGameId={activeGameId}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className={"app-main pkt-main" + (inGame ? " is-game" : "")}>
          {route.name === "home" && <UnifiedHomePage />}
          {route.name === "games" && <GamesPage />}
          {route.name === "game" && <GameSection gameId={route.gameId} feature={route.feature} />}
          {route.name === "national" && <NationalDexPage />}
          {route.name === "pokemon" &&
            /* national 语境走专用详情页（与地区图鉴 DetailPage 完全隔离，互不影响） */
            (detailQuery.get("national") === "1" ? (
              <NationalDetailPage speciesId={route.speciesId} query={detailQuery} />
            ) : (
              <DetailPage speciesId={route.speciesId} query={detailQuery} />
            ))}
          {route.name === "settings" && (
            <Suspense fallback={<div className="page muted">加载设置中…</div>}>
              <GlobalSettingsPage query={rawQuery} />
            </Suspense>
          )}
          {route.name === "not-found" && (
            <div className="page">
              <h1>未找到页面</h1>
              <p className="muted">{route.hash}</p>
            </div>
          )}
          <div hidden={route.name !== "calc"}>{visited.current.calc ? <CalcPage /> : null}</div>
          <div hidden={route.name !== "battle"}>
            {visited.current.battle ? <BattleSectionBoundary /> : null}
          </div>
        </main>
      </div>

      {/* 移动端底部 4-Tab（≤768px 常驻显示，包含游戏内页） */}
      <nav className="tab-bar" aria-label="主功能导航">
        {TABS.map((n) => (
          <button
            key={n.id}
            type="button"
            className={"tab-item" + (n.on ? " active" : "")}
            onClick={() => navigate(`#/${n.id}`)}
          >
            <span className="tab-ic">
              <MonoIcon name={n.icon} size={22} />
            </span>
            <span className="tab-label">{n.label}</span>
          </button>
        ))}
      </nav>

      {/* 移动端左侧抽屉：五作切换 + 当前游戏功能 + 设置 + 主题切换 */}
      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="宝可梦工具助手"
        side="left"
        width={296}
      >
        <div className="mob-drawer-body">
          <div className="mob-drawer-section">
            <div className="mob-drawer-title">切换游戏</div>
            {drawerGames.map((g) => {
              const total = g.dexes.reduce((a, d) => a + d.total, 0);
              const caught = g.dexes.reduce((a, d) => a + (drawerCounts[d.id] || 0), 0);
              const pct = total ? Math.round((caught / total) * 100) : 0;
              const on = currentDrawerGame?.id === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={"mob-drawer-game" + (on ? " on" : "")}
                  onClick={() => drawerGo(`#/game/${g.id}/dex`)}
                >
                  <span className="mob-drawer-game-logo">
                    <GameIcons gid={g.id} h={22} />
                  </span>
                  <span className="mob-drawer-game-info">
                    <span className="mob-drawer-game-head">
                      <span className="mob-drawer-game-name">{g.name_zh}</span>
                      <span className="mob-drawer-game-pct">
                        {caught}/{total}
                      </span>
                    </span>
                    <span className="game-prog-track compact">
                      <span className="game-prog-fill" style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {currentDrawerGame && (
            <>
              <div className="mob-drawer-sep" />
              <div className="mob-drawer-section">
                <div className="mob-drawer-title">{currentDrawerGame.name_zh} · 功能</div>
                {currentDrawerFeatures.map((f) => {
                  const on =
                    route.name === "game" &&
                    route.gameId === currentDrawerGame.id &&
                    route.feature === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      className={"mob-drawer-item" + (on ? " on" : "")}
                      onClick={() => drawerGo(`#/game/${currentDrawerGame.id}/${f.key}`)}
                    >
                      <MonoIcon name={f.icon} size={17} />
                      <span>{f.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="mob-drawer-sep" />
          <div className="mob-drawer-section">
            <button
              type="button"
              className={"mob-drawer-item" + (route.name === "home" ? " on" : "")}
              onClick={() => drawerGo("#/home")}
            >
              <MonoIcon name="home" size={17} />
              <span>首页</span>
            </button>
            <button
              type="button"
              className={"mob-drawer-item" + (route.name === "games" ? " on" : "")}
              onClick={() => drawerGo("#/games")}
            >
              <MonoIcon name="games" size={17} />
              <span>游戏中心</span>
            </button>
            <button
              type="button"
              className={"mob-drawer-item" + (route.name === "settings" ? " on" : "")}
              onClick={() => drawerGo("#/settings")}
            >
              <MonoIcon name="settings" size={17} />
              <span>全局设置</span>
            </button>
            <button type="button" className="mob-drawer-item" onClick={() => toggleLightDark()}>
              <MonoIcon name={resolvedMode === "dark" ? "sun" : "moon"} size={17} />
              <span>{resolvedMode === "dark" ? "切换为浅色模式" : "切换为深色模式"}</span>
            </button>
          </div>
        </div>
      </Drawer>

      {visited.current.palette ? (
        <Suspense fallback={null}>
          <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        </Suspense>
      ) : null}
    </div>
  );
}
