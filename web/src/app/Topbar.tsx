import { Fragment, useEffect, useMemo, useState } from "react";
import { version } from "../../package.json";
import { navigate, type Route } from "../lib/router";
import { FEATURES, loadGames, type GameRow } from "../components/games";
import { MonoIcon } from "../components/badges";

export interface TopbarProps {
  route: Route;
  rawQuery: URLSearchParams;
  activeGameId: string;
  onOpenPalette: () => void;
  onOpenMobileMenu: () => void;
}

interface CrumbItem {
  label: string;
  href?: string | undefined;
}

const SETTINGS_TAB_LABELS: Record<string, string> = {
  appearance: "外观与主题",
  data: "数据备份与迁移",
  dex: "图鉴与素材",
  battle: "对战与演出",
};

export function Topbar({
  route,
  rawQuery,
  activeGameId,
  onOpenPalette,
  onOpenMobileMenu,
}: TopbarProps): JSX.Element {
  const [games, setGames] = useState<GameRow[]>([]);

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

  const gameNameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of games) map.set(g.id, g.name_zh);
    return (gid: string): string => map.get(gid) ?? gid;
  }, [games]);

  const crumbs = useMemo((): CrumbItem[] => {
    const root: CrumbItem = { label: "首页", href: "#/home" };
    switch (route.name) {
      case "home":
        return [{ label: "首页" }];
      case "games":
        return [root, { label: "游戏中心" }];
      case "game": {
        const feat = FEATURES[route.feature];
        return [
          root,
          { label: "游戏中心", href: "#/games" },
          { label: gameNameOf(route.gameId), href: `#/game/${route.gameId}/dex` },
          { label: feat ? feat.label : route.feature },
        ];
      }
      case "national":
        return [root, { label: "全国图鉴" }];
      case "pokemon": {
        const idLabel = `#${String(route.speciesId).padStart(4, "0")}`;
        if (rawQuery.get("national") === "1") {
          return [root, { label: "全国图鉴", href: "#/national" }, { label: idLabel }];
        }
        const gid = activeGameId !== "default" ? activeGameId : "";
        if (gid) {
          return [
            root,
            { label: "游戏中心", href: "#/games" },
            { label: gameNameOf(gid), href: `#/game/${gid}/dex` },
            { label: idLabel },
          ];
        }
        return [root, { label: "图鉴详情" }, { label: idLabel }];
      }
      case "calc":
        return [root, { label: "伤害计算器" }];
      case "battle":
        return [root, { label: "模拟对战" }];
      case "settings": {
        const tabKey = rawQuery.get("tab") || "appearance";
        const tabLabel = SETTINGS_TAB_LABELS[tabKey] ?? SETTINGS_TAB_LABELS["appearance"]!;
        return [root, { label: "全局设置", href: "#/settings" }, { label: tabLabel }];
      }
      case "not-found":
        return [root, { label: "未找到页面" }];
    }
  }, [route, rawQuery, activeGameId, gameNameOf]);

  return (
    <header className="app-topbar">
      <button
        type="button"
        className="tb-menu-btn"
        onClick={onOpenMobileMenu}
        title="打开导航菜单"
        aria-label="打开导航菜单"
      >
        <MonoIcon name="menu" size={18} />
      </button>

      <div className="tb-nav-btns">
        <button
          type="button"
          className="tb-icon-btn"
          onClick={() => window.history.back()}
          title="后退"
          aria-label="后退"
        >
          <MonoIcon name="chevronLeft" size={16} />
        </button>
        <button
          type="button"
          className="tb-icon-btn"
          onClick={() => window.history.forward()}
          title="前进"
          aria-label="前进"
        >
          <MonoIcon name="chevronRight" size={16} />
        </button>
      </div>

      <nav className="tb-crumbs" aria-label="当前位置">
        {crumbs.map((c, idx) => {
          const isLast = idx === crumbs.length - 1;
          return (
            <Fragment key={`${idx}-${c.label}`}>
              {idx > 0 && (
                <span className="tb-crumb-sep" aria-hidden="true">
                  /
                </span>
              )}
              {c.href && !isLast ? (
                <button type="button" className="tb-crumb" onClick={() => navigate(c.href!)}>
                  {c.label}
                </button>
              ) : (
                <span className="tb-crumb is-current">{c.label}</span>
              )}
            </Fragment>
          );
        })}
      </nav>

      <button
        type="button"
        className="tb-search-btn"
        onClick={onOpenPalette}
        title="快速搜索 (Ctrl+K)"
        aria-label="快速搜索"
      >
        <MonoIcon name="search" size={14} />
        <span className="tb-search-text">搜索宝可梦 / 招式 / 特性…</span>
        <kbd className="tb-kbd">Ctrl+K</kbd>
      </button>

      <span className="tb-version">v{version}</span>
    </header>
  );
}
