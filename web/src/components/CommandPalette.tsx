/* 全局命令面板（Ctrl+K）：离线搜索宝可梦/形态/招式/特性/道具与快捷指令 */
import "./CommandPalette.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { navigate, parseHash, routeQuery, useHash } from "../lib/router";
import { usePkt } from "../state/game";
import { GAME_THEME_META, useWorkspace, type RecentPokemonItem } from "../state/workspace";
import { MoveClassBadge, MonoIcon, TypeBadge } from "./badges";
import {
  buildPokemonHref,
  loadCommandSearchIndex,
  QUICK_COMMANDS,
  resolvePokemonTargetGame,
  searchCommandIndex,
  searchCommands,
  type AbilitySearchEntry,
  type CommandActionEntry,
  type CommandSearchIndex,
  type ItemSearchEntry,
  type MoveSearchEntry,
  type PokemonSearchEntry,
} from "./command-search";
import { useBackCloser } from "./dialog";
import { PokeImg } from "./pokedex";

type PreviewEntry = MoveSearchEntry | AbilitySearchEntry | ItemSearchEntry;

type FlatPaletteItem =
  | { kind: "recent"; key: string; recent: RecentPokemonItem }
  | { kind: "pokemon"; key: string; entry: PokemonSearchEntry }
  | { kind: "move"; key: string; entry: MoveSearchEntry }
  | { kind: "ability"; key: string; entry: AbilitySearchEntry }
  | { kind: "item"; key: string; entry: ItemSearchEntry }
  | { kind: "command"; key: string; entry: CommandActionEntry };

function CommandGlyph({ icon }: { icon: string }): JSX.Element {
  if (icon === "settings") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    );
  }
  if (icon === "theme") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    );
  }
  if (icon === "sidebar") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <line x1="9" y1="4" x2="9" y2="20" />
      </svg>
    );
  }
  if (icon === "move") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    );
  }
  if (icon === "ability") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" />
      </svg>
    );
  }
  if (icon === "item") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 7h12l1 13H5L6 7z" />
        <path d="M9 7a3 3 0 0 1 6 0" />
      </svg>
    );
  }
  return <MonoIcon name={icon} size={16} />;
}

function PreviewPanel({
  preview,
  onClose,
}: {
  preview: PreviewEntry;
  onClose: () => void;
}): JSX.Element {
  if (preview.kind === "move") {
    const powerText = preview.power !== null ? String(preview.power) : "—";
    const accText = preview.accuracy !== null ? `${preview.accuracy}%` : "—";
    const ppText = preview.pp !== null ? String(preview.pp) : "待补充";
    return (
      <aside className="cmdk-preview" aria-label="招式详情预览">
        <div className="cmdk-preview-head">
          <div>
            <div className="cmdk-preview-kind">招式详情</div>
            <h3 className="cmdk-preview-title">{preview.nameZh || "待补充"}</h3>
            <div className="cmdk-preview-en">
              {preview.nameEn || preview.identifier || "待补充"}
            </div>
          </div>
          <button
            type="button"
            className="cmdk-preview-close"
            onClick={onClose}
            aria-label="关闭详情预览"
          >
            ×
          </button>
        </div>
        <div className="cmdk-preview-body">
          <div className="cmdk-preview-badges">
            <TypeBadge types={preview.typeZh} />
            <MoveClassBadge cls={preview.damageClass} />
            {preview.isSpread && <span className="cmdk-tag">扩散招式</span>}
            {preview.priority !== 0 && (
              <span className="cmdk-tag">
                优先度 {preview.priority > 0 ? `+${preview.priority}` : preview.priority}
              </span>
            )}
          </div>
          <div className="cmdk-stat-grid">
            <div className="cmdk-stat-cell">
              <div className="cmdk-stat-label">威力</div>
              <div className="cmdk-stat-val">{powerText}</div>
            </div>
            <div className="cmdk-stat-cell">
              <div className="cmdk-stat-label">命中</div>
              <div className="cmdk-stat-val">{accText}</div>
            </div>
            <div className="cmdk-stat-cell">
              <div className="cmdk-stat-label">PP</div>
              <div className="cmdk-stat-val">{ppText}</div>
            </div>
          </div>
          <div className="cmdk-section">
            <div className="cmdk-section-label">招式效果</div>
            <div className="cmdk-section-text">{preview.effectZh || "待补充"}</div>
          </div>
          <div className="cmdk-kv-list">
            <div className="cmdk-kv-row">
              <span className="cmdk-kv-key">编号</span>
              <span className="cmdk-kv-val">#{preview.id}</span>
            </div>
            <div className="cmdk-kv-row">
              <span className="cmdk-kv-key">登场世代</span>
              <span className="cmdk-kv-val">
                {preview.generation !== null ? `第 ${preview.generation} 世代` : "待补充"}
              </span>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  if (preview.kind === "ability") {
    return (
      <aside className="cmdk-preview" aria-label="特性详情预览">
        <div className="cmdk-preview-head">
          <div>
            <div className="cmdk-preview-kind">特性详情</div>
            <h3 className="cmdk-preview-title">{preview.nameZh || "待补充"}</h3>
            <div className="cmdk-preview-en">ID #{preview.abilityId}</div>
          </div>
          <button
            type="button"
            className="cmdk-preview-close"
            onClick={onClose}
            aria-label="关闭详情预览"
          >
            ×
          </button>
        </div>
        <div className="cmdk-preview-body">
          <div className="cmdk-section">
            <div className="cmdk-section-label">游戏内效果</div>
            <div className="cmdk-section-text">{preview.effect || "待补充"}</div>
          </div>
          <div className="cmdk-section">
            <div className="cmdk-section-label">简介</div>
            <div className="cmdk-section-text">{preview.intro || "待补充"}</div>
          </div>
          <div className="cmdk-section">
            <div className="cmdk-section-label">补充说明</div>
            {preview.extra.length > 0 ? (
              <ul className="cmdk-extra-list">
                {preview.extra.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : (
              <div className="cmdk-section-text">待补充</div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="cmdk-preview" aria-label="道具详情预览">
      <div className="cmdk-preview-head">
        <div>
          <div className="cmdk-preview-kind">道具详情</div>
          <h3 className="cmdk-preview-title">{preview.nameZh || "待补充"}</h3>
          <div className="cmdk-preview-en">{preview.identifier || "待补充"}</div>
        </div>
        <button
          type="button"
          className="cmdk-preview-close"
          onClick={onClose}
          aria-label="关闭详情预览"
        >
          ×
        </button>
      </div>
      <div className="cmdk-preview-body">
        <div className="cmdk-kv-list">
          <div className="cmdk-kv-row">
            <span className="cmdk-kv-key">中文名</span>
            <span className="cmdk-kv-val">{preview.nameZh || "待补充"}</span>
          </div>
          <div className="cmdk-kv-row">
            <span className="cmdk-kv-key">英文标识</span>
            <span className="cmdk-kv-val">{preview.identifier || "待补充"}</span>
          </div>
          <div className="cmdk-kv-row">
            <span className="cmdk-kv-key">编号</span>
            <span className="cmdk-kv-val">#{preview.id}</span>
          </div>
        </div>
        <div className="cmdk-section">
          <div className="cmdk-section-label">详细描述</div>
          <div className="cmdk-section-text">待补充</div>
        </div>
      </div>
    </aside>
  );
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}): JSX.Element | null {
  useBackCloser(open, onClose);

  const gameId = usePkt((s) => s.gameId);
  const hash = useHash();
  const route = useMemo(() => parseHash(hash), [hash]);
  const rawQuery = useMemo(() => routeQuery(hash), [hash]);
  const targetGameId = useMemo(
    () => resolvePokemonTargetGame(route, rawQuery, gameId),
    [route, rawQuery, gameId],
  );
  const recentPokemon = useWorkspace((s) => s.recentPokemon);
  const themeMode = useWorkspace((s) => s.themeMode);
  const setThemeMode = useWorkspace((s) => s.setThemeMode);
  const toggleLightDark = useWorkspace((s) => s.toggleLightDark);
  const toggleSidebar = useWorkspace((s) => s.toggleSidebar);

  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<CommandSearchIndex | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [preview, setPreview] = useState<PreviewEntry | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const fetchIndex = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    loadCommandSearchIndex()
      .then((loaded) => {
        setIndex(loaded);
        setLoading(false);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "离线索引加载失败";
        setLoadError(msg);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!open) {
      setPreview(null);
      return;
    }
    setActiveIndex(0);
    if (!index && !loading) {
      fetchIndex();
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, index, loading, fetchIndex]);

  const trimmedQuery = query.trim();
  const isEmptyQuery = trimmedQuery.length === 0;

  const recentSlice = useMemo(() => recentPokemon.slice(0, 8), [recentPokemon]);

  const results = useMemo(() => {
    if (isEmptyQuery) {
      return {
        query,
        pokemon: [] as PokemonSearchEntry[],
        moves: [] as MoveSearchEntry[],
        abilities: [] as AbilitySearchEntry[],
        items: [] as ItemSearchEntry[],
        commands: QUICK_COMMANDS.slice(),
        total: QUICK_COMMANDS.length,
      };
    }
    if (!index) {
      const commands = searchCommands(trimmedQuery);
      return {
        query,
        pokemon: [] as PokemonSearchEntry[],
        moves: [] as MoveSearchEntry[],
        abilities: [] as AbilitySearchEntry[],
        items: [] as ItemSearchEntry[],
        commands,
        total: commands.length,
      };
    }
    return searchCommandIndex(index, trimmedQuery);
  }, [index, isEmptyQuery, query, trimmedQuery]);

  const flatItems = useMemo<FlatPaletteItem[]>(() => {
    const list: FlatPaletteItem[] = [];
    if (isEmptyQuery) {
      for (const r of recentSlice) {
        list.push({
          kind: "recent",
          key: `r:${r.speciesId}:${r.formId}:${r.gameId || "nat"}`,
          recent: r,
        });
      }
      for (const cmd of results.commands) {
        list.push({ kind: "command", key: cmd.key, entry: cmd });
      }
      return list;
    }
    for (const entry of results.pokemon) list.push({ kind: "pokemon", key: entry.key, entry });
    for (const entry of results.moves) list.push({ kind: "move", key: entry.key, entry });
    for (const entry of results.abilities) list.push({ kind: "ability", key: entry.key, entry });
    for (const entry of results.items) list.push({ kind: "item", key: entry.key, entry });
    for (const entry of results.commands) list.push({ kind: "command", key: entry.key, entry });
    return list;
  }, [isEmptyQuery, recentSlice, results]);

  const clampedActive =
    flatItems.length === 0 ? 0 : Math.max(0, Math.min(activeIndex, flatItems.length - 1));

  useEffect(() => {
    setActiveIndex(0);
    if (isEmptyQuery) setPreview(null);
  }, [trimmedQuery, isEmptyQuery]);

  useEffect(() => {
    if (!open) return;
    const el = itemRefs.current.get(clampedActive);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [open, clampedActive, flatItems.length]);

  const executeItem = useCallback(
    (item: FlatPaletteItem) => {
      if (item.kind === "recent") {
        const gid = item.recent.national ? undefined : item.recent.gameId || targetGameId;
        navigate(buildPokemonHref(item.recent.speciesId, gid));
        onClose();
        return;
      }
      if (item.kind === "pokemon") {
        navigate(
          buildPokemonHref(item.entry.speciesId, targetGameId, item.entry.formSuffix || undefined),
        );
        onClose();
        return;
      }
      if (item.kind === "move" || item.kind === "ability" || item.kind === "item") {
        setPreview((cur) => (cur && cur.key === item.entry.key ? null : item.entry));
        return;
      }
      const cmd = item.entry;
      if (cmd.href) {
        navigate(cmd.href);
        onClose();
        return;
      }
      if (cmd.id === "toggle-theme") {
        toggleLightDark();
        onClose();
      } else if (cmd.id === "theme-light") {
        setThemeMode("light");
        onClose();
      } else if (cmd.id === "theme-dark") {
        setThemeMode("dark");
        onClose();
      } else if (cmd.id === "theme-system") {
        setThemeMode("system");
        onClose();
      } else if (cmd.id === "toggle-sidebar") {
        toggleSidebar();
        onClose();
      }
    },
    [targetGameId, onClose, setThemeMode, toggleLightDark, toggleSidebar],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!open || e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (preview) {
          setPreview(null);
        } else {
          onClose();
        }
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (flatItems.length === 0) return;
        setActiveIndex((cur) => (cur + 1) % flatItems.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (flatItems.length === 0) return;
        setActiveIndex((cur) => (cur - 1 + flatItems.length) % flatItems.length);
        return;
      }
      if (e.key === "Enter") {
        const target = flatItems[clampedActive];
        if (!target) return;
        e.preventDefault();
        executeItem(target);
      }
    },
    [open, preview, onClose, flatItems, clampedActive, executeItem],
  );

  useEffect(() => {
    if (!open) return;
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, handleKeyDown]);

  if (!open) return null;

  let cursor = 0;
  const registerBtn = (idx: number) => (el: HTMLButtonElement | null) => {
    if (el) itemRefs.current.set(idx, el);
    else itemRefs.current.delete(idx);
  };

  const themeBadgeLabel =
    themeMode === "light" ? "浅色" : themeMode === "dark" ? "深色" : "跟随系统";

  const renderCommandRow = (entry: CommandActionEntry, idx: number) => {
    const isActive = idx === clampedActive;
    return (
      <button
        key={entry.key}
        ref={registerBtn(idx)}
        type="button"
        role="option"
        aria-selected={isActive}
        className={`cmdk-item${isActive ? " is-active" : ""}`}
        onMouseEnter={() => setActiveIndex(idx)}
        onClick={() => executeItem({ kind: "command", key: entry.key, entry })}
      >
        <span className="cmdk-icon-box">
          <CommandGlyph icon={entry.icon} />
        </span>
        <span className="cmdk-item-main">
          <span className="cmdk-item-line">
            <span className="cmdk-item-title">{entry.label}</span>
            {entry.id === "toggle-theme" && <span className="cmdk-tag">{themeBadgeLabel}</span>}
          </span>
          <span className="cmdk-item-sub">{entry.desc}</span>
        </span>
        <span className="cmdk-item-hint">{entry.href ? "跳转" : "执行"}</span>
      </button>
    );
  };

  return (
    <div className="cmdk-mask" onClick={onClose}>
      <div
        className={`cmdk-dialog${preview ? " has-preview" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索与命令面板"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cmdk-input-row">
          <svg
            className="cmdk-search-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="cmdk-input"
            role="combobox"
            aria-expanded={open}
            aria-controls="cmdk-listbox"
            placeholder="搜索宝可梦、图鉴编号、形态、招式、特性、道具或快捷指令…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          {loading && <span className="cmdk-status-pill">索引加载中…</span>}
          {query.length > 0 && (
            <button
              type="button"
              className="cmdk-clear-btn"
              onClick={() => {
                setQuery("");
                setPreview(null);
                inputRef.current?.focus();
              }}
              aria-label="清空搜索"
            >
              ×
            </button>
          )}
          <span className="cmdk-kbd">Esc</span>
        </div>

        {loadError && (
          <div className="cmdk-error" role="alert">
            <span>离线搜索索引加载失败：{loadError}</span>
            <button type="button" className="cmdk-retry-btn" onClick={fetchIndex}>
              重试
            </button>
          </div>
        )}

        <div className="cmdk-body">
          <div id="cmdk-listbox" className="cmdk-list" role="listbox">
            {isEmptyQuery ? (
              <>
                {recentSlice.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-title">
                      <span>最近浏览</span>
                      <span className="cmdk-group-count">{recentSlice.length}</span>
                    </div>
                    {recentSlice.map((r) => {
                      const idx = cursor++;
                      const isActive = idx === clampedActive;
                      return (
                        <button
                          key={`r:${r.speciesId}:${r.formId}:${r.gameId || "nat"}`}
                          ref={registerBtn(idx)}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmdk-item${isActive ? " is-active" : ""}`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() =>
                            executeItem({
                              kind: "recent",
                              key: `r:${r.speciesId}:${r.formId}:${r.gameId || "nat"}`,
                              recent: r,
                            })
                          }
                        >
                          <span className="cmdk-sprite-box">
                            <PokeImg formId={r.formId || r.speciesId} size={30} />
                          </span>
                          <span className="cmdk-item-main">
                            <span className="cmdk-item-line">
                              <span className="cmdk-dex-no">
                                #{String(r.speciesId).padStart(4, "0")}
                              </span>
                              <span className="cmdk-item-title">{r.nameZh || "待补充"}</span>
                            </span>
                            <span className="cmdk-item-sub">
                              {r.national ? "全国图鉴" : r.gameId ? "继续浏览" : "宝可梦详情"}
                            </span>
                          </span>
                          <span className="cmdk-item-hint">跳转</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="cmdk-group">
                  <div className="cmdk-group-title">
                    <span>快捷指令</span>
                    <span className="cmdk-group-count">{results.commands.length}</span>
                  </div>
                  {results.commands.map((cmd) => renderCommandRow(cmd, cursor++))}
                </div>
              </>
            ) : flatItems.length === 0 ? (
              <div className="cmdk-empty">
                <div>
                  {loading ? "正在准备离线数据索引…" : `未找到与「${trimmedQuery}」匹配的结果`}
                </div>
                <div className="cmdk-empty-sub">
                  可尝试中文名、英文名、图鉴编号（如 25 / #0025）、形态（如 阿罗拉 / 超级）或指令名
                </div>
              </div>
            ) : (
              <>
                {results.pokemon.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-title">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span>宝可梦与形态</span>
                        <span className="cmdk-tag">
                          {targetGameId
                            ? `${GAME_THEME_META[targetGameId]?.name ?? targetGameId} · 地区图鉴`
                            : "全国图鉴"}
                        </span>
                      </span>
                      <span className="cmdk-group-count">{results.pokemon.length}</span>
                    </div>
                    {results.pokemon.map((entry) => {
                      const idx = cursor++;
                      const isActive = idx === clampedActive;
                      return (
                        <button
                          key={entry.key}
                          ref={registerBtn(idx)}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmdk-item${isActive ? " is-active" : ""}`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => executeItem({ kind: "pokemon", key: entry.key, entry })}
                        >
                          <span className="cmdk-sprite-box">
                            <PokeImg formId={entry.formId} size={30} />
                          </span>
                          <span className="cmdk-item-main">
                            <span className="cmdk-item-line">
                              <span className="cmdk-dex-no">#{entry.dexNo}</span>
                              <span className="cmdk-item-title">{entry.nameZh || "待补充"}</span>
                              {entry.formLabel && (
                                <span className="cmdk-tag">{entry.formLabel}</span>
                              )}
                            </span>
                            <span className="cmdk-item-sub">
                              {entry.nameEn || entry.speciesIdentifier}
                            </span>
                          </span>
                          <span className="cmdk-item-meta">
                            {entry.types && <TypeBadge types={entry.types} plain />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {results.moves.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-title">
                      <span>招式</span>
                      <span className="cmdk-group-count">{results.moves.length}</span>
                    </div>
                    {results.moves.map((entry) => {
                      const idx = cursor++;
                      const isActive = idx === clampedActive;
                      const isPreviewed = preview?.key === entry.key;
                      return (
                        <button
                          key={entry.key}
                          ref={registerBtn(idx)}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmdk-item${isActive ? " is-active" : ""}${
                            isPreviewed ? " is-previewed" : ""
                          }`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => executeItem({ kind: "move", key: entry.key, entry })}
                        >
                          <span className="cmdk-icon-box">
                            <CommandGlyph icon="move" />
                          </span>
                          <span className="cmdk-item-main">
                            <span className="cmdk-item-line">
                              <span className="cmdk-item-title">{entry.nameZh || "待补充"}</span>
                              <MoveClassBadge cls={entry.damageClass} />
                            </span>
                            <span className="cmdk-item-sub">
                              {entry.nameEn || entry.identifier}
                              {entry.power !== null ? ` · 威力 ${entry.power}` : ""}
                              {entry.accuracy !== null ? ` · 命中 ${entry.accuracy}%` : ""}
                            </span>
                          </span>
                          <span className="cmdk-item-meta">
                            {entry.typeZh && <TypeBadge types={entry.typeZh} plain />}
                            <span className="cmdk-item-hint">{isPreviewed ? "收起" : "预览"}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {results.abilities.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-title">
                      <span>特性</span>
                      <span className="cmdk-group-count">{results.abilities.length}</span>
                    </div>
                    {results.abilities.map((entry) => {
                      const idx = cursor++;
                      const isActive = idx === clampedActive;
                      const isPreviewed = preview?.key === entry.key;
                      return (
                        <button
                          key={entry.key}
                          ref={registerBtn(idx)}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmdk-item${isActive ? " is-active" : ""}${
                            isPreviewed ? " is-previewed" : ""
                          }`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => executeItem({ kind: "ability", key: entry.key, entry })}
                        >
                          <span className="cmdk-icon-box">
                            <CommandGlyph icon="ability" />
                          </span>
                          <span className="cmdk-item-main">
                            <span className="cmdk-item-line">
                              <span className="cmdk-item-title">{entry.nameZh || "待补充"}</span>
                            </span>
                            <span className="cmdk-item-sub">
                              {entry.intro || entry.effect || "待补充"}
                            </span>
                          </span>
                          <span className="cmdk-item-hint">{isPreviewed ? "收起" : "预览"}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {results.items.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-title">
                      <span>道具</span>
                      <span className="cmdk-group-count">{results.items.length}</span>
                    </div>
                    {results.items.map((entry) => {
                      const idx = cursor++;
                      const isActive = idx === clampedActive;
                      const isPreviewed = preview?.key === entry.key;
                      return (
                        <button
                          key={entry.key}
                          ref={registerBtn(idx)}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmdk-item${isActive ? " is-active" : ""}${
                            isPreviewed ? " is-previewed" : ""
                          }`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => executeItem({ kind: "item", key: entry.key, entry })}
                        >
                          <span className="cmdk-icon-box">
                            <CommandGlyph icon="item" />
                          </span>
                          <span className="cmdk-item-main">
                            <span className="cmdk-item-line">
                              <span className="cmdk-item-title">{entry.nameZh || "待补充"}</span>
                            </span>
                            <span className="cmdk-item-sub">{entry.identifier || "待补充"}</span>
                          </span>
                          <span className="cmdk-item-hint">{isPreviewed ? "收起" : "预览"}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {results.commands.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-title">
                      <span>快捷指令</span>
                      <span className="cmdk-group-count">{results.commands.length}</span>
                    </div>
                    {results.commands.map((cmd) => renderCommandRow(cmd, cursor++))}
                  </div>
                )}
              </>
            )}
          </div>

          {preview && <PreviewPanel preview={preview} onClose={() => setPreview(null)} />}
        </div>

        <div className="cmdk-footer">
          <div className="cmdk-footer-keys">
            <span className="cmdk-footer-tip">
              <span className="cmdk-kbd">↑</span>
              <span className="cmdk-kbd">↓</span>
              <span>选择</span>
            </span>
            <span className="cmdk-footer-tip">
              <span className="cmdk-kbd">Enter</span>
              <span>执行 / 预览</span>
            </span>
            <span className="cmdk-footer-tip">
              <span className="cmdk-kbd">Esc</span>
              <span>{preview ? "收起预览" : "关闭"}</span>
            </span>
          </div>
          <span>离线检索 · {isEmptyQuery ? "快捷入口" : `共 ${results.total} 条`}</span>
        </div>
      </div>
    </div>
  );
}
