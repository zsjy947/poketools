/* 游戏中心：五作宫格 + 全国图鉴独立入口（与首页指挥中心卡片视觉统一）。
 * 手机端（≤768）走 mx- 原生分支：全宽横幅卡。 */
import "./UnifiedHomePage.css";
import { useEffect, useState, type CSSProperties } from "react";
import { navigate } from "../lib/router";
import { loadGames, type GameRow } from "../components/games";
import { GameIcons, MonoIcon } from "../components/badges";
import { useIsMobile } from "../lib/useIsMobile";
import { NATIONAL_DEX, stateCounts } from "../state/user";
import { GAME_THEME_META, useWorkspace } from "../state/workspace";
import { DATA_BACKUP_EVENT } from "../battle/storage";
import { CrownBadge } from "./UnifiedHomePage";

export function GamesPage(): JSX.Element {
  const [games, setGames] = useState<GameRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>(() => stateCounts());
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);
  const isMobile = useIsMobile();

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
    const refresh = () => setCounts(stateCounts());
    refresh();
    window.addEventListener(DATA_BACKUP_EVENT, refresh);
    return () => {
      window.removeEventListener(DATA_BACKUP_EVENT, refresh);
    };
  }, [dataVersionTick]);

  const enter = (g: GameRow) => {
    navigate(`#/game/${g.id}/dex`);
  };
  const gameProgress = (g: GameRow) => {
    const total = g.dexes.reduce((a, d) => a + d.total, 0);
    const caught = g.dexes.reduce((a, d) => a + (counts[d.id] || 0), 0);
    const pct = total ? Math.round((caught / total) * 100) : 0;
    const complete = total > 0 && caught >= total;
    return { caught, total, pct, complete };
  };
  const natCaught = counts[NATIONAL_DEX] || 0;
  const natPct = Math.round((natCaught / 1025) * 100);
  const natComplete = natCaught >= 1025;

  /* ===== 手机端（≤768）原生分支：全宽横幅卡 ===== */
  if (isMobile)
    return (
      <div className="pkt-page mx-page">
        <h1 className="mx-page-title">游戏中心</h1>
        <div className="mx-games">
          {games.map((g) => {
            const prog = gameProgress(g);
            const accent = GAME_THEME_META[g.id]?.primary ?? "var(--p1)";
            return (
              <div
                key={g.id}
                className={"mx-game-card" + (prog.complete ? " is-complete" : "")}
                style={{ borderLeftWidth: 4, borderLeftColor: prog.complete ? "#eab308" : accent }}
                onClick={() => enter(g)}
              >
                <div className="mx-game-logo">
                  <GameIcons gid={g.id} h={44} />
                </div>
                <div className="mx-game-info">
                  <div className="mx-game-name-row">
                    <span className="mx-game-name">{g.name_zh}</span>
                    {prog.complete && <CrownBadge />}
                  </div>
                  <div className="mx-game-sub">
                    {g.generation === 9 ? "第九世代" : "第八世代"} · {g.dexes.length} 个图鉴 ·
                    已收集 {prog.caught}/{prog.total}
                  </div>
                  <div className="game-prog-track compact">
                    <div
                      className="game-prog-fill"
                      style={{
                        width: `${Math.min(100, prog.pct)}%`,
                        background: prog.complete ? "#eab308" : accent,
                      }}
                    />
                  </div>
                </div>
                <span className="mx-game-arrow">›</span>
              </div>
            );
          })}
          <div
            className={"mx-game-card national" + (natComplete ? " is-complete" : "")}
            onClick={() => navigate("#/national")}
          >
            <div className="mx-game-logo national">
              <MonoIcon name="dex" size={40} />
            </div>
            <div className="mx-game-info">
              <div className="mx-game-name-row">
                <span className="mx-game-name">全国图鉴</span>
                {natComplete && <CrownBadge />}
              </div>
              <div className="mx-game-sub">
                已收集 {natCaught}/1025 ({natPct}%) · 与各地区图鉴同步
              </div>
              <div className="game-prog-track compact">
                <div className="game-prog-fill" style={{ width: `${Math.min(100, natPct)}%` }} />
              </div>
            </div>
            <span className="mx-game-arrow">›</span>
          </div>
        </div>
      </div>
    );

  return (
    <div className="pkt-page">
      <div className="home-hero">
        <h1>游戏中心</h1>
      </div>
      <div className="game-grid">
        {games.map((g) => {
          const prog = gameProgress(g);
          const accent = GAME_THEME_META[g.id]?.primary ?? "var(--p1)";
          return (
            <div
              key={g.id}
              className={"game-card" + (prog.complete ? " is-complete" : "")}
              style={
                {
                  borderLeftWidth: 4,
                  borderLeftColor: prog.complete ? "#eab308" : accent,
                  "--g-accent": accent,
                } as CSSProperties
              }
              onClick={() => enter(g)}
            >
              {prog.complete && <CrownBadge className="game-card-crown" />}
              <GameIcons gid={g.id} h={46} />
              <div className="game-name">{g.name_zh}</div>
              <div className="game-sub">
                {g.generation === 9 ? "第九世代" : "第八世代"} · {g.dexes.length} 个图鉴 /{" "}
                {prog.total} 只
              </div>
              <div className="game-prog">
                <div className="game-prog-track">
                  <div
                    className="game-prog-fill"
                    style={{
                      width: `${Math.min(100, prog.pct)}%`,
                      background: prog.complete ? "#eab308" : accent,
                    }}
                  />
                </div>
                <span className="game-prog-txt">
                  {prog.caught}/{prog.total} ({prog.pct}%)
                </span>
              </div>
            </div>
          );
        })}
        <div
          className={"game-card national-card" + (natComplete ? " is-complete" : "")}
          onClick={() => navigate("#/national")}
        >
          {natComplete && <CrownBadge className="game-card-crown" />}
          <span className="national-ic-wrap">
            <MonoIcon name="dex" size={44} />
          </span>
          <div className="game-name">全国图鉴</div>
          <div className="game-sub">全 1025 种 · 形态收集 · 与各地区图鉴同步</div>
          <div className="game-prog">
            <div className="game-prog-track">
              <div className="game-prog-fill" style={{ width: `${Math.min(100, natPct)}%` }} />
            </div>
            <span className="game-prog-txt">
              {natCaught}/1025 ({natPct}%)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
