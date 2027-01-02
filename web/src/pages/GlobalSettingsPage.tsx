/**
 * 全局设置页（外观与主题 / 数据备份与迁移 / 图鉴与素材 / 对战与演出）。
 *
 * 懒加载红线：禁止引入 battle/store、battle/anim、team/showdown 或 engine-adapter。
 */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import "./GlobalSettingsPage.css";
import {
  ANIM_SPEED_PRESETS,
  BATTLE_SETTINGS_EVENT,
  DATA_BACKUP_EVENT,
  storage,
  type StoredSettings,
} from "../battle/storage";
import { confirmBox } from "../components/dialog";
import { toast } from "../components/toast";
import { Badge, Button, SegmentedControl } from "../components/ui";
import {
  applyBackupImport,
  exportFullBackup,
  formatBackupFilename,
  getLocalDataStats,
  parseBackupJson,
  previewBackupDiff,
  resetDataModule,
  type BackupSection,
  type LocalDataStats,
  type ParsedBackup,
  type ResetModuleKey,
} from "../state/backup";
import {
  GAME_THEME_META,
  useWorkspace,
  type ArenaSkin,
  type CardDensity,
  type ThemeMode,
} from "../state/workspace";

type SettingsTab = "appearance" | "data" | "dex" | "battle";

const VALID_TABS: ReadonlyArray<SettingsTab> = ["appearance", "data", "dex", "battle"];

const TAB_ITEMS: ReadonlyArray<{ id: SettingsTab; label: string }> = [
  { id: "appearance", label: "外观与主题" },
  { id: "data", label: "数据备份与迁移" },
  { id: "dex", label: "图鉴与素材" },
  { id: "battle", label: "对战与演出" },
];

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: "light", label: "亮色" },
  { value: "dark", label: "暗色" },
  { value: "system", label: "跟随系统" },
];

const DENSITY_OPTIONS: ReadonlyArray<{ value: CardDensity; label: string }> = [
  { value: "standard", label: "标准" },
  { value: "compact", label: "紧凑" },
];

const SPRITE_OPTIONS: ReadonlyArray<{ value: "modern" | "dex"; label: string }> = [
  { value: "modern", label: "现代静态图" },
  { value: "dex", label: "图鉴大图" },
];

const IMPORT_MODE_OPTIONS: ReadonlyArray<{ value: "merge" | "replace"; label: string }> = [
  { value: "merge", label: "合并导入" },
  { value: "replace", label: "覆盖导入" },
];

const THEME_ORDER: ReadonlyArray<string> = [
  "default",
  "sword-shield",
  "brilliant-diamond-shining-pearl",
  "legends-arceus",
  "scarlet-violet",
  "legends-za",
];

const ARENA_SKINS: ReadonlyArray<{ id: ArenaSkin; label: string; desc: string }> = [
  { id: "grass", label: "默认草地", desc: "清爽明亮的自然草场配色" },
  { id: "stadium", label: "竞技馆", desc: "冷灰沉稳的正式赛场氛围" },
  { id: "paldea", label: "帕底亚太晶场", desc: "橙紫蓝渐变的晶辉场地" },
  { id: "lumiose", label: "密阿雷夜景", desc: "深蓝霓虹与翠绿交织的夜空" },
];

const RESET_ITEMS: ReadonlyArray<{
  key: ResetModuleKey;
  label: string;
  desc: string;
  confirmText: string;
  danger?: boolean | undefined;
}> = [
  {
    key: "caught",
    label: "捕捉进度",
    desc: "清空全国与各地区图鉴已捕获记录",
    confirmText: "确定清空全部图鉴捕捉进度吗？此操作不可撤销。",
  },
  {
    key: "recipes",
    label: "自定义食谱",
    desc: "清空三明治与甜甜圈自建配方",
    confirmText: "确定清空全部自定义食谱吗？此操作不可撤销。",
  },
  {
    key: "battle_teams",
    label: "对战队伍与库",
    desc: "清空阵营 A/B 当前队伍与队伍库存档",
    confirmText: "确定清空对战队伍和队伍库吗？此操作不可撤销。",
  },
  {
    key: "battle_records",
    label: "对局记录",
    desc: "清空本地保存的对战录像与战绩",
    confirmText: "确定清空全部本地对局记录吗？此操作不可撤销。",
  },
  {
    key: "workspace",
    label: "外观偏好",
    desc: "恢复默认主题、密度、侧栏与竞技场皮肤",
    confirmText: "确定重置外观与工作区偏好吗？",
  },
  {
    key: "all",
    label: "全部清空",
    desc: "一键清空所有本地用户数据与偏好设置",
    confirmText: "警告：这将清空全部本地数据（捕捉进度、食谱、队伍、记录、设置）。确定继续吗？",
    danger: true,
  },
];

const SHORTCUTS: ReadonlyArray<{ keys: string[]; desc: string }> = [
  { keys: ["Ctrl", "K"], desc: "打开全局命令面板（快速跳转宝可梦、功能页）" },
  { keys: ["Esc"], desc: "关闭当前弹层、抽屉、下拉菜单或命令面板" },
  { keys: ["↑", "↓"], desc: "在命令面板结果列表中上下切换选中项" },
  { keys: ["Enter"], desc: "确认并跳转到命令面板当前高亮结果" },
  { keys: ["Alt", "←"], desc: "在浏览历史中返回上一页" },
  { keys: ["Alt", "→"], desc: "在浏览历史中前进到下一页" },
];

interface ManifestInfo {
  data_version?: string | undefined;
  generated_at?: string | undefined;
  file_count?: number | undefined;
  total_bytes?: number | undefined;
}

function parseTab(query?: URLSearchParams | undefined): SettingsTab {
  const raw = query?.get("tab") ?? "";
  for (const t of VALID_TABS) {
    if (t === raw) return t;
  }
  return "appearance";
}

function formatBytes(bytes?: number | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "待补充";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(iso?: string | undefined): string {
  if (!iso) return "待补充";
  return iso.replace("T", " ").slice(0, 19);
}

function activeSpeedPresetId(settings: StoredSettings): string {
  if (!settings.animation) return "instant";
  if (settings.animationSpeed <= 240) return "2x";
  if (settings.animationSpeed <= 340) return "1.5x";
  return "1x";
}

function hasSection(sections: BackupSection[], key: BackupSection): boolean {
  return sections.includes(key);
}

function SwitchControl({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}): JSX.Element {
  return (
    <label className="gset-switch">
      <input
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="gset-switch-track" aria-hidden="true">
        <span className="gset-switch-thumb" />
      </span>
    </label>
  );
}

export function GlobalSettingsPage({
  query,
}: {
  query?: URLSearchParams | undefined;
}): JSX.Element {
  const [tab, setTab] = useState<SettingsTab>(() => parseTab(query));
  const queryTab = query?.get("tab") ?? "";

  useEffect(() => {
    if (queryTab) {
      setTab(parseTab(query));
    }
  }, [queryTab, query]);

  // 工作区偏好（zustand）
  const themeMode = useWorkspace((s) => s.themeMode);
  const followGameTheme = useWorkspace((s) => s.followGameTheme);
  const sidebarCollapsed = useWorkspace((s) => s.sidebarCollapsed);
  const autoCollapseInBattle = useWorkspace((s) => s.autoCollapseInBattle);
  const cardDensity = useWorkspace((s) => s.cardDensity);
  const arenaSkin = useWorkspace((s) => s.arenaSkin);
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);
  const setThemeMode = useWorkspace((s) => s.setThemeMode);
  const setFollowGameTheme = useWorkspace((s) => s.setFollowGameTheme);
  const setSidebarCollapsed = useWorkspace((s) => s.setSidebarCollapsed);
  const setAutoCollapseInBattle = useWorkspace((s) => s.setAutoCollapseInBattle);
  const setCardDensity = useWorkspace((s) => s.setCardDensity);
  const setArenaSkin = useWorkspace((s) => s.setArenaSkin);

  // 对战设置（仅经 battle/storage.ts，零引擎依赖）
  const [battleSettings, setBattleSettings] = useState<StoredSettings>(() =>
    storage.loadSettings(),
  );
  useEffect(() => {
    const sync = (): void => setBattleSettings(storage.loadSettings());
    window.addEventListener(BATTLE_SETTINGS_EVENT, sync);
    window.addEventListener(DATA_BACKUP_EVENT, sync);
    return () => {
      window.removeEventListener(BATTLE_SETTINGS_EVENT, sync);
      window.removeEventListener(DATA_BACKUP_EVENT, sync);
    };
  }, []);

  const updateBattleSettings = (patch: Partial<StoredSettings>): void => {
    const next: StoredSettings = { ...battleSettings, ...patch };
    setBattleSettings(next);
    if (!storage.saveSettings(next)) {
      toast("设置保存失败（本地存储空间不足？）", "error");
    }
  };

  // 数据统计
  const [stats, setStats] = useState<LocalDataStats>(() => getLocalDataStats());
  useEffect(() => {
    setStats(getLocalDataStats());
  }, [dataVersionTick]);

  useEffect(() => {
    const onData = (): void => setStats(getLocalDataStats());
    window.addEventListener(DATA_BACKUP_EVENT, onData);
    return () => window.removeEventListener(DATA_BACKUP_EVENT, onData);
  }, []);

  // 数据导入流程
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [parseError, setParseError] = useState<string>("");
  const [parsedBackup, setParsedBackup] = useState<ParsedBackup | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [sourceLabel, setSourceLabel] = useState<string>("");

  const diffPreview = useMemo(() => {
    if (!parsedBackup) return null;
    return previewBackupDiff(parsedBackup.payload);
  }, [parsedBackup, dataVersionTick]);

  const handleParseText = (text: string, label: string): void => {
    setParseError("");
    try {
      const parsed = parseBackupJson(text);
      setParsedBackup(parsed);
      setSourceLabel(label);
      setImportMode("merge");
    } catch (err) {
      setParsedBackup(null);
      setSourceLabel("");
      setParseError(err instanceof Error ? err.message : "解析备份失败，请检查 JSON 格式。");
    }
  };

  const handleFile = (file: File | undefined): void => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      handleParseText(text, file.name);
    };
    reader.onerror = () => {
      setParsedBackup(null);
      setParseError("读取文件失败，请重试。");
    };
    reader.readAsText(file, "utf-8");
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files?.[0];
    handleFile(f);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    handleFile(f);
  };

  const handleExport = (): void => {
    try {
      const payload = exportFullBackup();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = formatBackupFilename();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast(`已导出 ${a.download}`, "success");
    } catch {
      toast("导出失败，请重试", "error");
    }
  };

  const handleConfirmImport = (): void => {
    if (!parsedBackup) return;
    const modeLabel = importMode === "merge" ? "合并导入" : "覆盖导入";
    const ok = confirmBox(
      importMode === "merge"
        ? "将按模块去重合并备份内容，保留本地已有记录。确定执行吗？"
        : "将使用备份中存在的模块覆盖本地对应数据（备份未包含的模块保持不变）。确定执行吗？",
      `确认${modeLabel}`,
    );
    if (!ok) return;
    const res = applyBackupImport(parsedBackup.payload, importMode);
    setStats(res.stats);
    setParsedBackup(null);
    setSourceLabel("");
    setPasteText("");
    if (res.ok) {
      toast(`${modeLabel}完成`, "success");
    } else {
      toast(`部分导入失败：${res.errors.join("；")}`, "error");
    }
  };

  const handleReset = (item: (typeof RESET_ITEMS)[number]): void => {
    if (!confirmBox(item.confirmText, `重置：${item.label}`)) return;
    resetDataModule(item.key);
    setStats(getLocalDataStats());
    toast(`已重置「${item.label}」`, "success");
  };

  // manifest 离线读取
  const [manifest, setManifest] = useState<ManifestInfo | null>(null);
  const [manifestFailed, setManifestFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/data/manifest.json")
      .then((r) => {
        if (!r.ok) throw new Error("manifest missing");
        return r.json() as Promise<ManifestInfo>;
      })
      .then((data) => {
        if (alive) {
          setManifest(data);
          setManifestFailed(false);
        }
      })
      .catch(() => {
        if (alive) setManifestFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const currentDocGame =
    typeof document !== "undefined"
      ? document.documentElement.dataset.game || "default"
      : "default";

  return (
    <div className="gset-page">
      <header className="gset-header">
        <div>
          <h1 className="gset-title">全局设置</h1>
          <p className="gset-subtitle">
            管理外观主题、本地数据备份与迁移、图鉴素材及对战演出偏好。
          </p>
        </div>
        <Badge tone="info">完全离线 · 本地存储</Badge>
      </header>

      <nav className="gset-tabs" role="tablist" aria-label="设置分区">
        {TAB_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`gset-tab${tab === item.id ? " is-active" : ""}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "appearance" && (
        <div className="gset-stack">
          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">界面外观</h2>
                <p className="gset-card-desc">
                  控制明暗配色与侧边栏工作区布局，修改后立即生效并自动保存。
                </p>
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">明暗模式</div>
                <div className="gset-row-hint">选择亮色、暗色或自动跟随操作系统外观设置。</div>
              </div>
              <div className="gset-row-control">
                <SegmentedControl<ThemeMode>
                  options={THEME_OPTIONS}
                  value={themeMode}
                  onChange={setThemeMode}
                  ariaLabel="明暗模式"
                />
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">随当前游戏切换主题色</div>
                <div className="gset-row-hint">
                  开启后进入不同 Switch 作品时自动应用该作品代表色；关闭后始终使用默认主题色。
                </div>
              </div>
              <div className="gset-row-control">
                <SwitchControl
                  checked={followGameTheme}
                  onChange={setFollowGameTheme}
                  ariaLabel="随当前游戏切换主题色"
                />
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">侧栏默认折叠</div>
                <div className="gset-row-hint">
                  收起桌面侧边栏为窄图标模式，释放更多图鉴与工具横向空间。
                </div>
              </div>
              <div className="gset-row-control">
                <SwitchControl
                  checked={sidebarCollapsed}
                  onChange={setSidebarCollapsed}
                  ariaLabel="侧栏默认折叠"
                />
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">进入对战自动收起侧栏</div>
                <div className="gset-row-hint">
                  在进入模拟对战工作区时自动折叠主侧栏，获得更宽阔的舞台视野。
                </div>
              </div>
              <div className="gset-row-control">
                <SwitchControl
                  checked={autoCollapseInBattle}
                  onChange={setAutoCollapseInBattle}
                  ariaLabel="进入对战自动收起侧栏"
                />
              </div>
            </div>
          </section>

          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">版本主题色预览</h2>
                <p className="gset-card-desc">
                  覆盖默认主题与全部 5 款 Switch 作品的双主色色卡；切换左侧游戏即可实时体验。
                </p>
              </div>
              <Badge tone={followGameTheme ? "accent" : "neutral"}>
                {followGameTheme ? "已开启版本联动" : "固定默认色"}
              </Badge>
            </div>

            <div className="gset-swatch-grid">
              {THEME_ORDER.map((id) => {
                const meta = GAME_THEME_META[id];
                if (!meta) return null;
                const isCurrent = currentDocGame === id;
                return (
                  <div key={id} className={`gset-swatch${isCurrent ? " is-current" : ""}`}>
                    <div className="gset-swatch-bars" aria-hidden="true">
                      <span className="gset-swatch-bar" style={{ backgroundColor: meta.primary }} />
                      <span
                        className="gset-swatch-bar"
                        style={{ backgroundColor: meta.secondary }}
                      />
                    </div>
                    <div className="gset-swatch-name">{meta.name}</div>
                    <div className="gset-swatch-hex">
                      {meta.primary} / {meta.secondary}
                    </div>
                    {isCurrent && (
                      <Badge tone="accent" size="sm">
                        当前生效
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {tab === "data" && (
        <div className="gset-stack">
          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">本地数据概览</h2>
                <p className="gset-card-desc">
                  所有数据仅保存在当前设备浏览器本地存储中，零云端上传。
                </p>
              </div>
              <Button variant="primary" onClick={handleExport}>
                一键导出全量 JSON
              </Button>
            </div>

            <div className="gset-stat-grid">
              <div className="gset-stat">
                <div className="gset-stat-value">{stats.caughtCount}</div>
                <div className="gset-stat-label">已捕捉宝可梦</div>
                <div className="gset-stat-sub">覆盖 {stats.dexCount} 个地区图鉴</div>
              </div>
              <div className="gset-stat">
                <div className="gset-stat-value">{stats.recipesCount}</div>
                <div className="gset-stat-label">自定义食谱</div>
                <div className="gset-stat-sub">三明治与甜甜圈配方</div>
              </div>
              <div className="gset-stat">
                <div className="gset-stat-value">{stats.teamLibraryCount}</div>
                <div className="gset-stat-label">队伍库存档</div>
                <div className="gset-stat-sub">当前槽位 {stats.battleTeamSlotsCount}/2</div>
              </div>
              <div className="gset-stat">
                <div className="gset-stat-value">{stats.battleRecordsCount}</div>
                <div className="gset-stat-label">本地对局记录</div>
                <div className="gset-stat-sub">上限 100 场</div>
              </div>
            </div>
          </section>

          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">导入备份与差异预览</h2>
                <p className="gset-card-desc">
                  支持本工具导出的 v2 全量 JSON 备份，也兼容老版桌面端 userstate.db 导出的 JSON。
                </p>
              </div>
            </div>

            <div
              className={`gset-dropzone${dragging ? " is-dragging" : ""}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
            >
              <div className="gset-dropzone-title">拖拽 JSON 备份文件到这里，或点击选择文件</div>
              <div className="gset-dropzone-hint">
                读取后先展示本地 vs 备份差异预览，不会立即修改现有数据
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="gset-file-input"
                onChange={handleFileInput}
              />
            </div>

            <details className="gset-paste-box">
              <summary className="gset-paste-summary">或展开手动粘贴 JSON 备份文本</summary>
              <textarea
                className="gset-textarea"
                placeholder='粘贴 JSON 内容（如 {"format":"poketools-backup","version":2,...} 或老版 {"caught_state":...}）'
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
              <div className="gset-actions">
                <Button size="sm" onClick={() => handleParseText(pasteText, "手动粘贴文本")}>
                  解析并预览差异
                </Button>
                {pasteText && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPasteText("");
                      setParseError("");
                    }}
                  >
                    清空文本
                  </Button>
                )}
              </div>
            </details>

            {parseError && <div className="gset-error">{parseError}</div>}

            {parsedBackup && diffPreview && (
              <div className="gset-preview">
                <div className="gset-preview-head">
                  <div className="gset-preview-title">差异预览：{sourceLabel || "待导入备份"}</div>
                  <Badge tone={diffPreview.kind === "v2" ? "success" : "warn"}>
                    {diffPreview.kind === "v2" ? "v2 全量备份" : "老版 userstate 备份"}
                  </Badge>
                </div>

                {diffPreview.kind === "legacy" && (
                  <div className="gset-note" style={{ marginBottom: 10 }}>
                    检测到老版 <code>userstate.db</code> 导出格式：导入时将自动同步全国图鉴（
                    <code>national</code>）并集，且保留本地已有的对战队伍、记录与设置。
                  </div>
                )}

                <div className="gset-table-wrap">
                  <table className="gset-table">
                    <thead>
                      <tr>
                        <th>数据模块</th>
                        <th>本地当前</th>
                        <th>备份文件</th>
                        <th>{importMode === "merge" ? "合并后预估" : "覆盖后结果"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>捕捉进度（全国 / 地区）</td>
                        <td>
                          {diffPreview.current.caughtCount} 只 / {diffPreview.current.dexCount} 个
                        </td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "caught_state")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "caught_state")
                            ? `${diffPreview.incoming.caughtCount} 只 / ${diffPreview.incoming.dexCount} 个`
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "caught_state")
                            ? importMode === "merge"
                              ? `${diffPreview.merged.caughtCount} 只 / ${diffPreview.merged.dexCount} 个`
                              : `${diffPreview.incoming.caughtCount} 只 / ${diffPreview.incoming.dexCount} 个`
                            : "保持本地"}
                        </td>
                      </tr>
                      <tr>
                        <td>自定义食谱</td>
                        <td>{diffPreview.current.recipesCount} 条</td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "custom_recipes")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "custom_recipes")
                            ? `${diffPreview.incoming.recipesCount} 条`
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "custom_recipes")
                            ? importMode === "merge"
                              ? `${diffPreview.merged.recipesCount} 条`
                              : `${diffPreview.incoming.recipesCount} 条`
                            : "保持本地"}
                        </td>
                      </tr>
                      <tr>
                        <td>队伍库存档</td>
                        <td>{diffPreview.current.teamLibraryCount} 套</td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "battle_team_library")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "battle_team_library")
                            ? `${diffPreview.incoming.teamLibraryCount} 套`
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "battle_team_library")
                            ? importMode === "merge"
                              ? `${diffPreview.merged.teamLibraryCount} 套`
                              : `${diffPreview.incoming.teamLibraryCount} 套`
                            : "保持本地"}
                        </td>
                      </tr>
                      <tr>
                        <td>对局记录</td>
                        <td>{diffPreview.current.battleRecordsCount} 场</td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "battle_records")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "battle_records")
                            ? `${diffPreview.incoming.battleRecordsCount} 场`
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "battle_records")
                            ? importMode === "merge"
                              ? `${diffPreview.merged.battleRecordsCount} 场`
                              : `${diffPreview.incoming.battleRecordsCount} 场`
                            : "保持本地"}
                        </td>
                      </tr>
                      <tr>
                        <td>当前对战队伍</td>
                        <td>{diffPreview.current.hasBattleTeams ? "有" : "空"}</td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "battle_teams")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "battle_teams")
                            ? diffPreview.incoming.hasBattleTeams
                              ? "有"
                              : "空"
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "battle_teams")
                            ? importMode === "merge"
                              ? diffPreview.merged.hasBattleTeams
                                ? "有（仅补空槽位）"
                                : "空"
                              : diffPreview.incoming.hasBattleTeams
                                ? "有"
                                : "空"
                            : "保持本地"}
                        </td>
                      </tr>
                      <tr>
                        <td>对战设置</td>
                        <td>{diffPreview.current.hasBattleSettings ? "已配置" : "默认"}</td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "battle_settings")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "battle_settings")
                            ? diffPreview.incoming.hasBattleSettings
                              ? "包含"
                              : "空"
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "battle_settings")
                            ? importMode === "merge"
                              ? "浅合并"
                              : diffPreview.incoming.hasBattleSettings
                                ? "覆盖"
                                : "重置为默认"
                            : "保持本地"}
                        </td>
                      </tr>
                      <tr>
                        <td>外观与工作区偏好</td>
                        <td>{diffPreview.current.hasWorkspacePrefs ? "已配置" : "默认"}</td>
                        <td
                          className={
                            hasSection(diffPreview.presentSections, "workspace_prefs")
                              ? ""
                              : "is-muted"
                          }
                        >
                          {hasSection(diffPreview.presentSections, "workspace_prefs")
                            ? diffPreview.incoming.hasWorkspacePrefs
                              ? "包含"
                              : "空"
                            : "未包含"}
                        </td>
                        <td>
                          {hasSection(diffPreview.presentSections, "workspace_prefs")
                            ? importMode === "merge"
                              ? "浅合并"
                              : diffPreview.incoming.hasWorkspacePrefs
                                ? "覆盖"
                                : "重置为默认"
                            : "保持本地"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="gset-mode-row">
                  <SegmentedControl<"merge" | "replace">
                    options={IMPORT_MODE_OPTIONS}
                    value={importMode}
                    onChange={setImportMode}
                    ariaLabel="导入模式"
                  />
                  <div className="gset-actions" style={{ marginTop: 0 }}>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setParsedBackup(null);
                        setSourceLabel("");
                      }}
                    >
                      取消
                    </Button>
                    <Button
                      variant={importMode === "replace" ? "danger" : "primary"}
                      onClick={handleConfirmImport}
                    >
                      {importMode === "merge" ? "确认合并导入" : "确认覆盖导入"}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">老版桌面端 userstate.db 迁移说明</h2>
              </div>
            </div>
            <div className="gset-note">
              若您曾使用旧版桌面端并将数据保存在 <code>data/userstate.db</code>
              ，可在仓库根目录执行：
              <br />
              <code>python scripts/export_userstate.py</code>
              <br />
              脚本会生成 <code>data/userstate_export.json</code>，随后在上方拖入或粘贴该 JSON
              文件即可迁移。 导入时会自动补全全国图鉴（<code>national</code>
              ）并集，且不会覆盖现有对战队伍与记录。
            </div>
          </section>

          <section className="gset-card gset-card-danger">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">分模块重置</h2>
                <p className="gset-card-desc">
                  所有重置操作均会弹出二次确认框。建议重置前先导出一次全量 JSON 备份。
                </p>
              </div>
            </div>
            <div className="gset-reset-grid">
              {RESET_ITEMS.map((item) => (
                <div key={item.key} className={`gset-reset-item${item.danger ? " is-danger" : ""}`}>
                  <div>
                    <div className="gset-reset-name">{item.label}</div>
                    <div className="gset-reset-desc">{item.desc}</div>
                  </div>
                  <Button
                    size="sm"
                    variant={item.danger ? "danger" : "default"}
                    onClick={() => handleReset(item)}
                  >
                    重置
                  </Button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "dex" && (
        <div className="gset-stack">
          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">图鉴与精灵图显示</h2>
                <p className="gset-card-desc">调整图鉴卡片信息密度与精灵图素材尺寸偏好。</p>
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">精灵图风格</div>
                <div className="gset-row-hint">切换对战与图鉴预览使用的精灵图清晰度口径。</div>
              </div>
              <div className="gset-row-control">
                <SegmentedControl<"modern" | "dex">
                  options={SPRITE_OPTIONS}
                  value={battleSettings.spriteDexSize ? "dex" : "modern"}
                  onChange={(v) => updateBattleSettings({ spriteDexSize: v === "dex" })}
                  ariaLabel="精灵图风格"
                />
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">图鉴卡片密度</div>
                <div className="gset-row-hint">紧凑模式可在同一屏幕浏览更多宝可梦条目。</div>
              </div>
              <div className="gset-row-control">
                <SegmentedControl<CardDensity>
                  options={DENSITY_OPTIONS}
                  value={cardDensity}
                  onChange={setCardDensity}
                  ariaLabel="图鉴卡片密度"
                />
              </div>
            </div>
          </section>

          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">离线静态数据包信息</h2>
                <p className="gset-card-desc">
                  读取自本地 /data/manifest.json，构建期生成、运行时零联网。
                </p>
              </div>
              <Badge tone={manifestFailed ? "warn" : "success"}>
                {manifestFailed ? "未读取到清单" : "本地就绪"}
              </Badge>
            </div>

            <div className="gset-meta-grid">
              <div className="gset-meta-item">
                <div className="gset-meta-k">数据版本指纹</div>
                <div className="gset-meta-v">{manifest?.data_version || "待补充"}</div>
              </div>
              <div className="gset-meta-item">
                <div className="gset-meta-k">生成时间</div>
                <div className="gset-meta-v">{formatTimestamp(manifest?.generated_at)}</div>
              </div>
              <div className="gset-meta-item">
                <div className="gset-meta-k">分片文件数</div>
                <div className="gset-meta-v">
                  {typeof manifest?.file_count === "number"
                    ? `${manifest.file_count} 个`
                    : "待补充"}
                </div>
              </div>
              <div className="gset-meta-item">
                <div className="gset-meta-k">数据总大小</div>
                <div className="gset-meta-v">{formatBytes(manifest?.total_bytes)}</div>
              </div>
            </div>

            <div className="gset-note">
              离线更新指引：本应用不包含在线自动更新检查。如需同步最新图鉴与招式数据，请在开发环境按{" "}
              <code>AGENTS.md</code>「数据管线」顺序重跑：
              <br />
              <code>build_db → build_z_moves → build_db → scrape_52poke → export_static_data</code>
              <br />
              完成后重新构建前端或打包安装包即可生效。
            </div>
          </section>
        </div>
      )}

      {tab === "battle" && (
        <div className="gset-stack">
          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">演出与计时</h2>
                <p className="gset-card-desc">与模拟对战页实时同步，修改后自动持久化到本地。</p>
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">动画演出</div>
                <div className="gset-row-hint">
                  关闭后对局以信息流直落终态，适合快速复盘或测试。
                </div>
              </div>
              <div className="gset-row-control">
                <SwitchControl
                  checked={battleSettings.animation}
                  onChange={(checked) => updateBattleSettings({ animation: checked })}
                  ariaLabel="动画演出开关"
                />
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">演出速度预设</div>
                <div className="gset-row-hint">一键切换 1× / 1.5× / 2× 或瞬间结算。</div>
              </div>
              <div className="gset-row-control">
                <SegmentedControl<string>
                  options={ANIM_SPEED_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
                  value={activeSpeedPresetId(battleSettings)}
                  onChange={(id) => {
                    const preset = ANIM_SPEED_PRESETS.find((p) => p.id === id);
                    if (!preset) return;
                    updateBattleSettings(
                      preset.enabled
                        ? { animation: true, animationSpeed: preset.speedMs }
                        : { animation: false },
                    );
                  }}
                  ariaLabel="演出速度预设"
                />
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">速度微调</div>
                <div className="gset-row-hint">每条事件基准时长（120–1200ms，步进 60ms）。</div>
              </div>
              <div className="gset-row-control">
                <div className="gset-range-wrap">
                  <input
                    type="range"
                    className="gset-range"
                    min={120}
                    max={1200}
                    step={60}
                    value={battleSettings.animationSpeed}
                    onChange={(e) =>
                      updateBattleSettings({ animationSpeed: Number(e.target.value) })
                    }
                    aria-label="演出速度微调"
                  />
                  <span className="gset-range-val">{battleSettings.animationSpeed}ms</span>
                </div>
              </div>
            </div>

            <div className="gset-row">
              <div className="gset-row-info">
                <div className="gset-row-label">计时训练</div>
                <div className="gset-row-hint">
                  模拟 VGC 计时规则（每指令 45s / 每局 7min / 总 20min，超时自动待机）。
                </div>
              </div>
              <div className="gset-row-control">
                <SwitchControl
                  checked={battleSettings.timers}
                  onChange={(checked) => updateBattleSettings({ timers: checked })}
                  ariaLabel="计时训练开关"
                />
              </div>
            </div>
          </section>

          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">竞技场皮肤</h2>
                <p className="gset-card-desc">选择模拟对战舞台背景视觉风格。</p>
              </div>
            </div>

            <div className="gset-skin-grid">
              {ARENA_SKINS.map((skin) => {
                const active = arenaSkin === skin.id;
                return (
                  <button
                    key={skin.id}
                    type="button"
                    className={`gset-skin-card${active ? " is-active" : ""}`}
                    onClick={() => setArenaSkin(skin.id)}
                  >
                    <div className={`gset-skin-preview skin-${skin.id}`} aria-hidden="true" />
                    <div className="gset-skin-title">{skin.label}</div>
                    <div className="gset-skin-desc">{skin.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="gset-card">
            <div className="gset-card-head">
              <div>
                <h2 className="gset-card-title">快捷键速查</h2>
                <p className="gset-card-desc">常用桌面键盘快捷键一览。</p>
              </div>
            </div>
            <div className="gset-table-wrap">
              <table className="gset-table">
                <thead>
                  <tr>
                    <th style={{ width: 180 }}>快捷键</th>
                    <th>功能说明</th>
                  </tr>
                </thead>
                <tbody>
                  {SHORTCUTS.map((row) => (
                    <tr key={row.desc}>
                      <td>
                        {row.keys.map((k, idx) => (
                          <span key={k}>
                            {idx > 0 && " + "}
                            <kbd className="gset-kbd">{k}</kbd>
                          </span>
                        ))}
                      </td>
                      <td>{row.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
