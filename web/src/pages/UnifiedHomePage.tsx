import "./UnifiedHomePage.css";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { navigate } from "../lib/router";
import { usePkt } from "../state/game";
import { NATIONAL_DEX, stateCounts } from "../state/user";
import { GAME_THEME_META, useWorkspace } from "../state/workspace";
import { DATA_BACKUP_EVENT, storage, type StoredBattleRecord } from "../battle/storage";
import { loadGames, type GameRow } from "../components/games";
import { GameIcons, MonoIcon } from "../components/badges";
import { PokeImg } from "../components/pokedex";

const DEFAULT_HERO_GAME = "scarlet-violet";

function CrownIcon(): JSX.Element {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 18h18l1.2-10.2-5.4 4.1L12 5l-4.8 6.9L1.8 7.8 3 18zm1 2.2h16v1.8H4v-1.8z" />
    </svg>
  );
}

export function CrownBadge({ className }: { className?: string | undefined }): JSX.Element {
  return (
    <span
      className={"uhome-crown-badge" + (className ? ` ${className}` : "")}
      title="全图鉴收集完成"
    >
      <CrownIcon />
      <span>100% 全收集</span>
    </span>
  );
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return "未知时间";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function UnifiedHomePage(): JSX.Element {
  const lastGame = usePkt((s) => s.gameId);
  const recentPokemon = useWorkspace((s) => s.recentPokemon);
  const battleActive = useWorkspace((s) => s.battleActive);
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);
  const setPendingBattleNav = useWorkspace((s) => s.setPendingBattleNav);

  const [games, setGames] = useState<GameRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>(() => stateCounts());
  const [records, setRecords] = useState<StoredBattleRecord[]>(() =>
    storage
      .loadRecords()
      .slice()
      .sort((a, b) => b.playedAt - a.playedAt)
      .slice(0, 3),
  );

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
    const refresh = () => {
      setCounts(stateCounts());
      setRecords(
        storage
          .loadRecords()
          .slice()
          .sort((a, b) => b.playedAt - a.playedAt)
          .slice(0, 3),
      );
    };
    refresh();
    window.addEventListener(DATA_BACKUP_EVENT, refresh);
    return () => {
      window.removeEventListener(DATA_BACKUP_EVENT, refresh);
    };
  }, [dataVersionTick]);

  const heroGameId = lastGame && lastGame in GAME_THEME_META ? lastGame : DEFAULT_HERO_GAME;
  const heroMeta = GAME_THEME_META[heroGameId] ?? GAME_THEME_META["default"]!;
  const heroGame = useMemo(
    () => games.find((g) => g.id === heroGameId) ?? null,
    [games, heroGameId],
  );

  const natCaught = counts[NATIONAL_DEX] || 0;
  const natPct = Math.round((natCaught / 1025) * 100);

  const heroStyle = {
    "--hero-c1": heroMeta.primary,
    "--hero-c2": heroMeta.secondary,
  } as CSSProperties;

  const gameProgress = (g: GameRow) => {
    const total = g.dexes.reduce((a, d) => a + d.total, 0);
    const caught = g.dexes.reduce((a, d) => a + (counts[d.id] || 0), 0);
    const pct = total ? Math.round((caught / total) * 100) : 0;
    const complete = total > 0 && caught >= total;
    return { caught, total, pct, complete };
  };

  const quickTools = [
    { label: "全国图鉴", icon: "dex", href: "#/national" },
    { label: "伤害计算器", icon: "calc", href: "#/calc" },
    { label: "模拟对战", icon: "battle", href: "#/battle" },
    { label: "全局设置", icon: "settings", href: "#/settings" },
  ];

  const openContinueBattle = () => {
    setPendingBattleNav({ page: "battle", createdAt: Date.now() });
    navigate("#/battle");
  };

  const openReplay = (recordId: string) => {
    setPendingBattleNav({ page: "replay", recordId, createdAt: Date.now() });
    navigate("#/battle");
  };

  return (
    <div className="uhome">
      <section className="uhome-hero" style={heroStyle}>
        <img
          className="uhome-hero-bg"
          src="/assets/home_hero.jpg"
          alt=""
          onError={(e) => {
            (e.target as HTMLElement).style.display = "none";
          }}
        />
        <div className="uhome-hero-scrim">
          <div className="uhome-hero-left">
            <div className="uhome-hero-badge-row">
              <span className="uhome-hero-logo-wrap">
                <GameIcons gid={heroGameId} h={22} />
              </span>
              <span className="uhome-hero-eyebrow">
                {heroGame ? `上次浏览：${heroGame.name_zh}` : heroMeta.name}
              </span>
            </div>
            <h1 className="uhome-hero-title">宝可梦工具助手</h1>
            <p className="uhome-hero-sub">
              剑盾 · 晶灿钻石/明亮珍珠 · 传说 阿尔宙斯 · 朱紫 · 传说 Z-A
            </p>
            <div className="uhome-hero-actions">
              <button
                type="button"
                className="uhome-cta"
                onClick={() => navigate(`#/game/${heroGameId}/dex`)}
              >
                <MonoIcon name="dex" size={16} />
                <span>继续上次图鉴</span>
              </button>
              <button type="button" className="uhome-cta-ghost" onClick={() => navigate("#/calc")}>
                <MonoIcon name="calc" size={15} />
                <span>伤害计算器</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="uhome-nat-card"
            onClick={() => navigate("#/national")}
            title="打开全国图鉴"
          >
            <div className="uhome-nat-top">
              <span>全国图鉴总进度</span>
              <MonoIcon name="chevronRight" size={14} />
            </div>
            <div className="uhome-nat-num">
              <strong>{natCaught} / 1025</strong>
              <span className="uhome-nat-pct">{natPct}%</span>
            </div>
            <div className="uhome-nat-track">
              <span className="uhome-nat-fill" style={{ width: `${natPct}%` }} />
            </div>
          </button>
        </div>
      </section>

      <div className="uhome-grid">
        <section className="uhome-panel" aria-label="五作全收集进度">
          <div className="uhome-panel-head">
            <h2 className="uhome-panel-title">
              <MonoIcon name="games" size={17} />
              <span>五作全收集进度</span>
            </h2>
            <button type="button" className="uhome-panel-link" onClick={() => navigate("#/games")}>
              游戏中心 →
            </button>
          </div>
          <div className="uhome-games-grid">
            {games.map((g) => {
              const prog = gameProgress(g);
              const accent = GAME_THEME_META[g.id]?.primary ?? "var(--p1)";
              return (
                <button
                  key={g.id}
                  type="button"
                  className={"uhome-game-card" + (prog.complete ? " is-complete" : "")}
                  style={{ "--g-accent": accent } as CSSProperties}
                  onClick={() => navigate(`#/game/${g.id}/dex`)}
                >
                  <div className="uhome-game-top">
                    <span className="uhome-game-logos">
                      <GameIcons gid={g.id} h={28} />
                    </span>
                    {prog.complete && <CrownBadge />}
                  </div>
                  <div>
                    <div className="uhome-game-name">{g.name_zh}</div>
                    <div className="uhome-game-meta">
                      {g.generation === 9 ? "第九世代" : "第八世代"} · {g.dexes.length} 个图鉴
                    </div>
                  </div>
                  <div className="uhome-game-prog">
                    <div className="uhome-game-prog-row">
                      <span>
                        {prog.caught} / {prog.total}
                      </span>
                      <strong>{prog.pct}%</strong>
                    </div>
                    <div className="uhome-game-prog-track">
                      <span
                        className="uhome-game-prog-fill"
                        style={{ width: `${Math.min(100, prog.pct)}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="uhome-rail">
          <section className="uhome-panel" aria-label="最近浏览宝可梦">
            <div className="uhome-panel-head">
              <h2 className="uhome-panel-title">
                <MonoIcon name="sparkles" size={16} />
                <span>最近浏览宝可梦</span>
              </h2>
            </div>
            {recentPokemon.length === 0 ? (
              <div className="uhome-empty">还没有浏览记录，打开任意宝可梦详情页即可快速回看。</div>
            ) : (
              <div className="uhome-recent-grid">
                {recentPokemon.slice(0, 8).map((item) => {
                  const href = item.national
                    ? `#/pokemon/${item.speciesId}?national=1`
                    : item.gameId
                      ? `#/pokemon/${item.speciesId}?game=${encodeURIComponent(item.gameId)}`
                      : `#/pokemon/${item.speciesId}?national=1`;
                  return (
                    <button
                      key={`${item.speciesId}-${item.formId}`}
                      type="button"
                      className="uhome-recent-item"
                      onClick={() => navigate(href)}
                      title={`${item.nameZh} #${String(item.speciesId).padStart(4, "0")}`}
                    >
                      <PokeImg formId={item.formId} size={46} />
                      <span className="uhome-recent-id">
                        #{String(item.speciesId).padStart(4, "0")}
                      </span>
                      <span className="uhome-recent-name">{item.nameZh}</span>
                      {item.national && <span className="uhome-recent-tag">全国</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="uhome-panel" aria-label="最近对局与快捷工具">
            <div className="uhome-panel-head">
              <h2 className="uhome-panel-title">
                <MonoIcon name="battle" size={16} />
                <span>最近对局与快捷工具</span>
              </h2>
            </div>

            {battleActive && (
              <button type="button" className="uhome-live-banner" onClick={openContinueBattle}>
                <span className="uhome-live-left">
                  <span className="uhome-live-dot" aria-hidden="true" />
                  <span>对局进行中 · 继续对战</span>
                </span>
                <MonoIcon name="chevronRight" size={15} />
              </button>
            )}

            {records.length === 0 ? (
              <div className="uhome-empty" style={{ marginBottom: 12 }}>
                暂无对局记录，前往模拟对战开始第一场对决。
              </div>
            ) : (
              <div className="uhome-records">
                {records.map((rec) => (
                  <div key={rec.id} className="uhome-rec-row">
                    <div className="uhome-rec-info">
                      <div className="uhome-rec-winner">胜者：{rec.winner || "未分胜负"}</div>
                      <div className="uhome-rec-meta">
                        {rec.turns} 回合 · {formatShortTime(rec.playedAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="uhome-rec-replay"
                      onClick={() => openReplay(rec.id)}
                    >
                      回放
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="uhome-tools-grid">
              {quickTools.map((t) => (
                <button
                  key={t.href}
                  type="button"
                  className="uhome-tool-btn"
                  onClick={() => navigate(t.href)}
                >
                  <MonoIcon name={t.icon} size={15} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
