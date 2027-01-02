import { useEffect, useMemo, useState } from "react";
import { navigate, type Route } from "../lib/router";
import { usePkt } from "../state/game";
import { stateCounts } from "../state/user";
import { resolveThemeMode, useWorkspace } from "../state/workspace";
import { FEATURES, loadGames, type GameRow } from "../components/games";
import { GameIcons, MonoIcon } from "../components/badges";
import { Popover } from "../components/ui";

export interface SidebarProps {
  route: Route;
  rawQuery: URLSearchParams;
  activeGameId: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function PokeballEmblem(): JSX.Element {
  return (
    <svg
      className="sb-logo-svg"
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.5 12a9.5 9.5 0 0 1 19 0h-6.3a3.2 3.2 0 0 0-6.4 0z"
        fill="currentColor"
        fillOpacity={0.22}
      />
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth={1.85} />
      <path
        d="M2.5 12h6.3M15.2 12h6.3"
        stroke="currentColor"
        strokeWidth={1.85}
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth={1.85} />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <path
        d="M6.4 8.2a6.4 6.4 0 0 1 3.4-2.4"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
        opacity={0.75}
      />
    </svg>
  );
}

function calcGameProgress(game: GameRow, counts: Record<string, number>) {
  const total = game.dexes.reduce((sum, d) => sum + d.total, 0);
  const caught = game.dexes.reduce((sum, d) => sum + (counts[d.id] || 0), 0);
  const pct = total ? Math.round((caught / total) * 100) : 0;
  return { caught, total, pct };
}

export function Sidebar({
  route,
  rawQuery,
  activeGameId,
  collapsed,
  onToggleCollapse,
}: SidebarProps): JSX.Element {
  const lastGame = usePkt((s) => s.gameId);
  const battleActive = useWorkspace((s) => s.battleActive);
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);
  const themeMode = useWorkspace((s) => s.themeMode);
  const toggleLightDark = useWorkspace((s) => s.toggleLightDark);

  const [games, setGames] = useState<GameRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>(() => stateCounts());
  const [switcherOpen, setSwitcherOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadGames()
      .then((list) => {
        if (alive) setGames(list);
      })
      .catch(() => {
        if (alive) setGames([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setCounts(stateCounts());
  }, [dataVersionTick, switcherOpen]);

  const effectiveGameId = activeGameId !== "default" ? activeGameId : lastGame;
  const currentGame = useMemo(() => {
    if (!games.length) return null;
    if (effectiveGameId) {
      const found = games.find((g) => g.id === effectiveGameId);
      if (found) return found;
    }
    return games[0] ?? null;
  }, [games, effectiveGameId]);

  const currentFeatures = useMemo(
    () =>
      (currentGame?.features ?? ["dex", "ev"])
        .map((k) => FEATURES[k])
        .filter((f): f is (typeof FEATURES)[string] => Boolean(f)),
    [currentGame],
  );

  const resolvedMode = resolveThemeMode(themeMode);
  const isGamesActive =
    route.name === "games" ||
    route.name === "game" ||
    (route.name === "pokemon" && !rawQuery.get("national"));

  const currentProg = currentGame ? calcGameProgress(currentGame, counts) : null;

  return (
    <aside className={"app-sidebar" + (collapsed ? " is-collapsed" : "")} aria-label="主导航侧栏">
      <div className="sb-brand">
        <button
          type="button"
          className="sb-brand-btn"
          onClick={() => navigate("#/home")}
          title="宝可梦工具助手 · 返回首页"
        >
          <span className="sb-brand-mark">
            <PokeballEmblem />
          </span>
          {!collapsed && (
            <span className="sb-brand-text">
              <span className="sb-brand-title">宝可梦工具助手</span>
              <span className="sb-brand-sub">Pokétools</span>
            </span>
          )}
        </button>
        <button
          type="button"
          className="sb-collapse-btn"
          onClick={onToggleCollapse}
          title={collapsed ? "展开侧栏" : "折叠侧栏"}
          aria-label={collapsed ? "展开侧栏" : "折叠侧栏"}
        >
          <MonoIcon name={collapsed ? "chevronRight" : "sidebar"} size={16} />
        </button>
      </div>

      <div className="sb-body">
        <div className="sb-section">
          <button
            type="button"
            className={"sb-item" + (route.name === "home" ? " on" : "")}
            onClick={() => navigate("#/home")}
            title="主页"
          >
            <span className="sb-item-ic">
              <MonoIcon name="home" size={18} />
            </span>
            {!collapsed && <span className="sb-item-label">主页</span>}
          </button>

          <div className="sb-section-label">当前游戏</div>
          <Popover
            portal
            open={switcherOpen}
            onOpenChange={(next) => {
              setSwitcherOpen(next);
              if (next) setCounts(stateCounts());
            }}
            placement={collapsed ? "right" : "bottom"}
            align="start"
            panelClassName="sb-game-menu"
            ariaLabel="切换当前游戏"
            trigger={
              <button
                type="button"
                className={"sb-game-trigger" + (isGamesActive ? " on" : "")}
                title={currentGame ? `切换游戏（当前：${currentGame.name_zh}）` : "选择游戏"}
              >
                <span className="sb-game-trigger-ic">
                  {currentGame ? (
                    <GameIcons gid={currentGame.id} h={collapsed ? 18 : 20} />
                  ) : (
                    <span className="sb-game-dot" />
                  )}
                </span>
                {!collapsed && (
                  <>
                    <span className="sb-game-trigger-meta">
                      <span className="sb-game-name">
                        {currentGame ? currentGame.name_zh : "选择游戏"}
                      </span>
                      {currentProg && (
                        <span className="sb-game-trigger-prog">
                          {currentProg.caught}/{currentProg.total} ({currentProg.pct}%)
                        </span>
                      )}
                    </span>
                    <MonoIcon name="chevronDown" size={14} />
                  </>
                )}
              </button>
            }
          >
            {(close) => (
              <div className="sb-game-menu-inner">
                <div className="sb-game-menu-head">
                  <span>切换游戏</span>
                  <button
                    type="button"
                    className="sb-game-hub-link"
                    onClick={() => {
                      close();
                      navigate("#/games");
                    }}
                  >
                    游戏中心
                  </button>
                </div>
                <div className="sb-game-list">
                  {games.map((g) => {
                    const prog = calcGameProgress(g, counts);
                    const isCurrent = currentGame?.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className={"sb-game-opt" + (isCurrent ? " on" : "")}
                        onClick={() => {
                          close();
                          navigate(`#/game/${g.id}/dex`);
                        }}
                      >
                        <span className="sb-game-opt-logo">
                          <GameIcons gid={g.id} h={20} />
                        </span>
                        <span className="sb-game-opt-info">
                          <span className="sb-game-opt-row">
                            <span className="sb-game-opt-name">{g.name_zh}</span>
                            <span className="sb-game-opt-cnt">
                              {prog.caught}/{prog.total}
                            </span>
                          </span>
                          <span className="game-prog-track compact">
                            <span className="game-prog-fill" style={{ width: `${prog.pct}%` }} />
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {collapsed && currentGame && currentFeatures.length > 0 && (
                  <div className="sb-game-menu-features">
                    <div className="sb-game-menu-subhead">{currentGame.name_zh} · 功能</div>
                    {currentFeatures.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        className={
                          "sb-subitem" +
                          (route.name === "game" &&
                          route.gameId === currentGame.id &&
                          route.feature === f.key
                            ? " on"
                            : "")
                        }
                        onClick={() => {
                          close();
                          navigate(`#/game/${currentGame.id}/${f.key}`);
                        }}
                      >
                        <MonoIcon name={f.icon} size={15} />
                        <span>{f.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Popover>

          {!collapsed && currentGame && (
            <div className="sb-sublist" role="navigation" aria-label="当前游戏功能">
              {currentFeatures.map((f) => {
                const isFeatureOn =
                  route.name === "game" &&
                  route.gameId === currentGame.id &&
                  route.feature === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    className={"sb-subitem" + (isFeatureOn ? " on" : "")}
                    onClick={() => navigate(`#/game/${currentGame.id}/${f.key}`)}
                    title={f.desc}
                  >
                    <MonoIcon name={f.icon} size={15} />
                    <span>{f.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="sb-section">
          <div className="sb-section-label">工具</div>
          <button
            type="button"
            className={
              "sb-item" +
              (route.name === "national" ||
              (route.name === "pokemon" && rawQuery.get("national") === "1")
                ? " on"
                : "")
            }
            onClick={() => navigate("#/national")}
            title="全国图鉴"
          >
            <span className="sb-item-ic">
              <MonoIcon name="dex" size={18} />
            </span>
            {!collapsed && <span className="sb-item-label">全国图鉴</span>}
          </button>

          <button
            type="button"
            className={"sb-item" + (route.name === "calc" ? " on" : "")}
            onClick={() => navigate("#/calc")}
            title="伤害计算器"
          >
            <span className="sb-item-ic">
              <MonoIcon name="calc" size={18} />
            </span>
            {!collapsed && <span className="sb-item-label">伤害计算器</span>}
          </button>

          <button
            type="button"
            className={"sb-item" + (route.name === "battle" ? " on" : "")}
            onClick={() => navigate("#/battle")}
            title={battleActive ? "模拟对战（进行中）" : "模拟对战"}
          >
            <span className="sb-item-ic">
              <MonoIcon name="battle" size={18} />
            </span>
            {!collapsed && <span className="sb-item-label">模拟对战</span>}
            {battleActive && (
              <span className="sb-live-dot" title="对战进行中" aria-label="对战进行中" />
            )}
          </button>
        </div>
      </div>

      <div className="sb-footer">
        <button
          type="button"
          className={"sb-item" + (route.name === "settings" ? " on" : "")}
          onClick={() => navigate("#/settings")}
          title="全局设置"
        >
          <span className="sb-item-ic">
            <MonoIcon name="settings" size={18} />
          </span>
          {!collapsed && <span className="sb-item-label">全局设置</span>}
        </button>

        <button
          type="button"
          className="sb-item"
          onClick={() => toggleLightDark()}
          title={resolvedMode === "dark" ? "切换为浅色主题" : "切换为深色主题"}
          aria-label={resolvedMode === "dark" ? "切换为浅色主题" : "切换为深色主题"}
        >
          <span className="sb-item-ic">
            <MonoIcon name={resolvedMode === "dark" ? "sun" : "moon"} size={18} />
          </span>
          {!collapsed && (
            <span className="sb-item-label">
              {resolvedMode === "dark" ? "浅色模式" : "深色模式"}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
