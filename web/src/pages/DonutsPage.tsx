/* Z-A 甜甜圈工房页（自 Vue donuts.js 迁移：四表 + 我的配方 + 风味加权预览） */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  POWER_COLORS,
  TYPE_LIST,
  createCustomRecipe,
  deleteCustomRecipe,
  fetchCustomRecipes,
  fetchDonuts,
  type BerryRow,
  type CustomRecipeRow,
  type DonutsResponse,
} from "../data/api";
import { toast } from "../components/toast";
import { Modal } from "../components/dialog";
import { MonoIcon } from "../components/badges";
import { Badge, Button } from "../components/ui";
import {
  FilterBar,
  LoadingState,
  PageHero,
  SearchInput,
  fmtRecipeItems,
} from "../components/PageChrome";

type FlavorKey = "sweet" | "spicy" | "sour" | "bitter" | "fresh";
const FLAVOR_KEYS: FlavorKey[] = ["sweet", "spicy", "sour", "bitter", "fresh"];
const FLAVOR_NAMES: Record<FlavorKey, string> = {
  sweet: "甜",
  spicy: "辣",
  sour: "酸",
  bitter: "苦",
  fresh: "鲜",
};
const STAR_THRESHOLDS = [120, 240, 350, 700, 960];

export function DonutsPage(): JSX.Element {
  const [loading, setLoading] = useState(true);
  const [d, setD] = useState<DonutsResponse | null>(null);
  const [tab, setTab] = useState("special");
  const [berryQ, setBerryQ] = useState("");
  const [customList, setCustomList] = useState<CustomRecipeRow[]>([]);
  const [editorDlg, setEditorDlg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editor, setEditor] = useState({
    name: "",
    effects: [{ power: "", type: "", level: 1 }],
    ingredients: [] as Array<{ name: string; count: number }>,
  });

  useEffect(() => {
    fetchDonuts()
      .then(setD)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const loadCustom = useCallback(() => {
    fetchCustomRecipes("legends-za")
      .then(setCustomList)
      .catch(() => setCustomList([]));
  }, []);
  useEffect(() => {
    void loadCustom();
  }, [loadCustom]);

  const filteredBerries = useMemo(
    () => (d ? d.berries.filter((b) => !berryQ || b.name.includes(berryQ)) : []),
    [d, berryQ],
  );
  const powerNames = useMemo((): string[] => {
    if (!d) return [];
    const names: string[] = d.flavor_powers.map((f) => String(f.power).replace(/·.+/, ""));
    return [...new Set(names)];
  }, [d]);

  function openEditor(): void {
    setEditor({ name: "", effects: [{ power: "", type: "", level: 1 }], ingredients: [] });
    setEditorDlg(true);
  }

  function addBerry(name: string): void {
    if (name && !editor.ingredients.some((x) => x.name === name)) {
      setEditor({ ...editor, ingredients: [...editor.ingredients, { name, count: 1 }] });
    }
  }

  const berryTotal = editor.ingredients.reduce((a, b) => a + b.count, 0);

  const fmtList = fmtRecipeItems;

  /* 风味预览：五维求和 → 阈值定★ → 3★ 起产生风味力量 */
  const flavorPreview = useMemo(() => {
    if (!d || !editor.ingredients.length) return null;
    const sums: Record<FlavorKey, number> = { sweet: 0, spicy: 0, sour: 0, bitter: 0, fresh: 0 };
    for (const it of editor.ingredients) {
      const b = d.berries.find((x) => x.name === it.name);
      if (b) for (const k of FLAVOR_KEYS) sums[k] += (b[k] || 0) * (it.count || 1);
    }
    const entries: Array<[FlavorKey, number]> = FLAVOR_KEYS.map(
      (k) => [k, sums[k]] as [FlavorKey, number],
    ).sort((a, b) => b[1] - a[1]);
    const star = STAR_THRESHOLDS.filter((th) => entries[0]![1] >= th).length;
    const powers: string[] = [];
    if (star >= 3) {
      const zh = FLAVOR_NAMES[entries[0]![0]];
      const seen = new Set<string>();
      for (const fp of d.flavor_powers) {
        if (fp.flavor === zh && !seen.has(fp.power)) {
          seen.add(fp.power);
          powers.push(fp.power);
        }
      }
    }
    return { sums: entries, star, maxFlavor: entries[0]![0], second: entries[1]!, powers };
  }, [d, editor.ingredients]);

  async function saveCustom(): Promise<void> {
    const effects = editor.effects.filter((e) => e.power);
    if (!effects.length) {
      toast("风味力量为必填", "warning");
      return;
    }
    const total = editor.ingredients.reduce((a, b) => a + b.count, 0);
    if (total < 3 || total > 8) {
      toast("树果合计需要 3~8 个（同种可多个）", "warning");
      return;
    }
    setSaving(true);
    try {
      await createCustomRecipe({
        profile_id: 1,
        game: "legends-za",
        name: editor.name,
        effects,
        ingredients: editor.ingredients,
        seasonings: [],
      });
      setEditorDlg(false);
      await loadCustom();
      toast("已保存", "success");
    } catch (e) {
      toast(String((e as Error).message || e), "error");
    } finally {
      setSaving(false);
    }
  }

  async function removeCustom(r: CustomRecipeRow): Promise<void> {
    await deleteCustomRecipe(r.id);
    await loadCustom();
  }

  function flClass(flavor: string): string {
    return (
      (
        {
          甜: "fl-sweet",
          辣: "fl-spicy",
          酸: "fl-sour",
          苦: "fl-bitter",
          鲜: "fl-fresh",
        } as Record<string, string>
      )[flavor] || ""
    );
  }

  if (loading) return <LoadingState />;

  return (
    <div className="pkt-page">
      <div className="page-head">
        <span className="page-title">甜甜圈工房</span>
        <Badge tone="warn">传说 Z-A</Badge>
        <span className="muted-13">旅馆Ｚ安馨儿的甜甜圈店 · 树果配方与风味力量</span>
      </div>

      <PageHero src="/assets/donut_hero.jpg" alt="甜甜圈工房" />

      {d && (
        <>
          <div className="pkt-alert info">
            <b>{d.intro || "在旅馆Ｚ的安馨儿的甜甜圈店可以制作甜甜圈。"}</b>
            <div>
              最初使用 3 个树果和密阿雷黄油；获得异次元黄油后最多可使用 8
              个树果。特殊甜甜圈可打开通往传说宝可梦的扭洞。
            </div>
          </div>

          <div className="pkt-tabs">
            <button
              className={"pkt-tab" + (tab === "special" ? " on" : "")}
              onClick={() => setTab("special")}
            >
              特殊配方 ({d.special.length})
            </button>
            <button
              className={"pkt-tab" + (tab === "types" ? " on" : "")}
              onClick={() => setTab("types")}
            >
              基础甜甜圈 ({d.types.length})
            </button>
            <button
              className={"pkt-tab" + (tab === "berries" ? " on" : "")}
              onClick={() => setTab("berries")}
            >
              树果效果 ({d.berries.length})
            </button>
            <button
              className={"pkt-tab" + (tab === "powers" ? " on" : "")}
              onClick={() => setTab("powers")}
            >
              风味力量 ({d.flavor_powers.length})
            </button>
            <button
              className={"pkt-tab" + (tab === "custom" ? " on" : "")}
              onClick={() => setTab("custom")}
            >
              我的配方 ({customList.length})
            </button>
          </div>

          {tab === "special" && (
            <div className="sand-grid">
              {d.special.map((s) => (
                <div key={s.name} className="sand-card donut-card">
                  <div className="donut-img-wrap">
                    <img
                      className="donut-img"
                      src={`/assets/donut_${s.name}.png`}
                      loading="lazy"
                      onError={(e) => ((e.target as HTMLElement).style.display = "none")}
                    />
                  </div>
                  <h4>
                    <MonoIcon name="donut" size={18} /> {s.name}
                  </h4>
                  <div className="flavor-row">
                    {FLAVOR_KEYS.map((k) => (
                      <span
                        key={k}
                        className={"flavor-chip fl-" + k}
                        style={{ opacity: s[k] ? 1 : 0.25 }}
                      >
                        {FLAVOR_NAMES[k]} {s[k]}
                      </span>
                    ))}
                  </div>
                  <div className="ing">
                    <b>食材：</b>
                    {s.ingredients}
                  </div>
                  <div className="ing">
                    <b>风味力量：</b>
                    {s.power}
                  </div>
                  <div className="ing">
                    <b>失控超级进化：</b>
                    {s.target}
                  </div>
                  <div className="ing">
                    <b>扭洞：</b>
                    {s.rift}
                  </div>
                  <div className="ing">
                    <b>位置：</b>
                    {s.location}
                  </div>
                  <div className="ing desc">{s.desc}</div>
                </div>
              ))}
            </div>
          )}

          {tab === "types" && (
            <div className="sand-grid">
              {d.types.map((t) => (
                <div key={t.name} className="sand-card">
                  <div className="donut-img-wrap small">
                    <img
                      className="donut-img"
                      src={`/assets/donut_${t.name}甜甜圈.png`}
                      loading="lazy"
                      onError={(e) => ((e.target as HTMLElement).style.display = "none")}
                    />
                  </div>
                  <h4>
                    <span className={"flavor-chip " + flClass(t.flavor)}>{t.flavor}</span>
                    {t.name}
                  </h4>
                  <div className="ing desc">{t.desc}</div>
                  <div className="ing" style={{ color: "var(--muted-2)" }}>
                    树果 ×N（0→★5，风味随树果变化）
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "berries" && (
            <>
              <FilterBar
                activeCount={berryQ ? 1 : 0}
                onReset={() => setBerryQ("")}
                rightSlot={<span className="muted-13">{filteredBerries.length} 种</span>}
              >
                <SearchInput
                  value={berryQ}
                  onChange={setBerryQ}
                  placeholder="搜索树果"
                  width={180}
                />
              </FilterBar>
              <div className="pkt-table-wrap" style={{ maxHeight: 520 }}>
                <table className="pkt-table pkt-table-sm">
                  <thead>
                    <tr>
                      <th style={{ minWidth: 110 }}>树果</th>
                      {Object.values(FLAVOR_NAMES).map((v) => (
                        <th key={v} style={{ width: 70 }}>
                          {v}
                        </th>
                      ))}
                      <th style={{ width: 90 }}>增幅等级</th>
                      <th style={{ width: 90 }}>饱腹能量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBerries.map((row) => (
                      <tr key={row.name}>
                        <td>
                          <b>{row.name}</b>
                        </td>
                        {FLAVOR_KEYS.map((k) => (
                          <td
                            key={k}
                            style={{
                              color: row[k] ? "var(--ink)" : "var(--muted-2)",
                              opacity: row[k] ? 1 : 0.45,
                              fontWeight: row[k] >= 15 ? 700 : 400,
                            }}
                          >
                            {row[k] || "·"}
                          </td>
                        ))}
                        <td>{row.boost}</td>
                        <td>{row.energy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === "powers" && (
            <div className="pkt-table-wrap" style={{ maxHeight: 560 }}>
              <table className="pkt-table pkt-table-sm">
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>风味</th>
                    <th style={{ width: 130 }}>力量</th>
                    <th style={{ minWidth: 260 }}>说明</th>
                    <th style={{ minWidth: 130 }}>Lv.1</th>
                    <th style={{ minWidth: 130 }}>Lv.2</th>
                    <th style={{ minWidth: 150 }}>Lv.3</th>
                    <th style={{ width: 130 }}>前缀</th>
                  </tr>
                </thead>
                <tbody>
                  {d.flavor_powers.map((row, i) => (
                    <tr key={i}>
                      <td>
                        <span className={"flavor-chip " + flClass(row.flavor)}>{row.flavor}</span>
                      </td>
                      <td>{row.power}</td>
                      <td>{row.effect}</td>
                      <td>{row.lv1}</td>
                      <td>{row.lv2}</td>
                      <td>{row.lv3}</td>
                      <td>{row.prefix}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "custom" && (
            <>
              <div className="page-head">
                <span className="muted-13">自由组合记录</span>
                <div className="spacer" />
                <Button variant="primary" size="sm" onClick={openEditor}>
                  ＋ 录入配方
                </Button>
              </div>
              {customList.length ? (
                <div className="sand-grid">
                  {customList.map((r) => (
                    <div key={r.id} className="sand-card custom">
                      <h4>
                        <MonoIcon name="donut" size={18} /> {r.name}
                        <Button
                          variant="danger"
                          size="sm"
                          style={{ float: "right" }}
                          onClick={() => void removeCustom(r)}
                        >
                          删除
                        </Button>
                      </h4>
                      <div>
                        {r.effects.map((e, i) => (
                          <span
                            key={i}
                            className="power-badge"
                            style={{ ["--p" as string]: POWER_COLORS[e.power] || "var(--muted)" }}
                          >
                            {e.power}
                            {e.type ? `：${e.type}` : ""} Lv.{e.level}
                          </span>
                        ))}
                      </div>
                      <div className="ing">
                        <b>树果：</b>
                        {fmtList(r.ingredients)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-hint" style={{ padding: 30 }}>
                  还没有自定义配方
                </div>
              )}
            </>
          )}
        </>
      )}

      <Modal
        open={editorDlg}
        title="录入自定义甜甜圈配方"
        width={520}
        onClose={() => setEditorDlg(false)}
      >
        <div className="pkt-form">
          <div className="pkt-form-row">
            <span className="lbl">名称</span>
            <input
              className="pkt-input flex1"
              placeholder="可选"
              maxLength={24}
              value={editor.name}
              onChange={(e) => setEditor({ ...editor, name: e.target.value })}
            />
          </div>
          <div className="pkt-form-row">
            <span className="lbl">风味力量</span>
            <div className="flex1">
              {editor.effects.map((e2, i) => (
                <div key={i} className="fld-row">
                  <select
                    className={"pkt-select" + (e2.power ? "" : " unset")}
                    style={{ width: 140 }}
                    value={e2.power}
                    onChange={(ev) =>
                      setEditor({
                        ...editor,
                        effects: editor.effects.map((x, j) =>
                          j === i ? { ...x, power: ev.target.value } : x,
                        ),
                      })
                    }
                  >
                    <option value="">选择力量</option>
                    {powerNames.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <select
                    className={"pkt-select w100" + (e2.type ? "" : " unset")}
                    value={e2.type}
                    onChange={(ev) =>
                      setEditor({
                        ...editor,
                        effects: editor.effects.map((x, j) =>
                          j === i ? { ...x, type: ev.target.value } : x,
                        ),
                      })
                    }
                  >
                    <option value="">选择属性</option>
                    {TYPE_LIST.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    className="pkt-select"
                    style={{ width: 80 }}
                    value={e2.level}
                    onChange={(ev) =>
                      setEditor({
                        ...editor,
                        effects: editor.effects.map((x, j) =>
                          j === i ? { ...x, level: Number(ev.target.value) } : x,
                        ),
                      })
                    }
                  >
                    {[1, 2, 3].map((v) => (
                      <option key={v} value={v}>
                        Lv.{v}
                      </option>
                    ))}
                  </select>
                  {editor.effects.length > 1 && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() =>
                        setEditor({ ...editor, effects: editor.effects.filter((_, j) => j !== i) })
                      }
                    >
                      删
                    </Button>
                  )}
                </div>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setEditor({
                    ...editor,
                    effects: [...editor.effects, { power: "", type: "", level: 1 }],
                  })
                }
              >
                ＋ 添加
              </Button>
            </div>
          </div>
          <div className="pkt-form-row">
            <span className="lbl">树果</span>
            <div className="flex1">
              <BerryPicker berries={d ? d.berries : []} onAdd={addBerry} />
              {editor.ingredients.map((it, i) => (
                <div key={it.name} className="qty-row">
                  <span className="qty-name">{it.name}</span>
                  <input
                    type="number"
                    className="pkt-input w96"
                    min={1}
                    max={8}
                    value={it.count}
                    onChange={(ev) =>
                      setEditor({
                        ...editor,
                        ingredients: editor.ingredients.map((x, j) =>
                          j === i ? { ...x, count: Number(ev.target.value) } : x,
                        ),
                      })
                    }
                  />
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() =>
                      setEditor({
                        ...editor,
                        ingredients: editor.ingredients.filter((_, j) => j !== i),
                      })
                    }
                  >
                    删
                  </Button>
                </div>
              ))}
              <div
                className={
                  "berry-count" +
                  (berryTotal > 0 && (berryTotal < 3 || berryTotal > 8) ? " bad" : "")
                }
              >
                合计 {berryTotal} / 8 个（最少 3 个；黄油随剧情固定，无需选择）
              </div>
              {flavorPreview && (
                <div className="flavor-preview">
                  <div className="fp-row">
                    <span className="fp-lbl">风味合计</span>
                    {flavorPreview.sums.map(([k, v]) => (
                      <span
                        key={k}
                        className={"flavor-chip " + flClass(FLAVOR_NAMES[k]!)}
                        style={{ opacity: v > 0 ? 1 : 0.35 }}
                      >
                        {FLAVOR_NAMES[k]} {v}
                      </span>
                    ))}
                  </div>
                  <div className="fp-row">
                    <span className="fp-lbl">风味级别</span>
                    <span className="fp-star">
                      {"★".repeat(flavorPreview.star)}
                      {flavorPreview.star < 5 ? "☆".repeat(5 - flavorPreview.star) : ""}
                    </span>
                    {flavorPreview.star >= 3 ? (
                      <span style={{ color: "var(--ok)" }}>达到 3★，将产生风味力量</span>
                    ) : (
                      <span style={{ color: "var(--muted-2)" }}>未达 3★，不产生风味力量</span>
                    )}
                  </div>
                  {flavorPreview.star >= 3 && (
                    <div className="fp-row">
                      <span className="fp-lbl">预期力量</span>
                      <span style={{ fontSize: "12.5px", color: "var(--ink-2)" }}>
                        由最大风味「{FLAVOR_NAMES[flavorPreview.maxFlavor]}」决定 （次高「
                        {FLAVOR_NAMES[flavorPreview.second[0]]!} {flavorPreview.second[1]}
                        」影响具体种类）：
                        {flavorPreview.powers.map((pw) => (
                          <span key={pw} className="pkt-chip" style={{ margin: "2px 4px 2px 0" }}>
                            {pw}
                          </span>
                        ))}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="pkt-modal-foot">
          <Button variant="default" onClick={() => setEditorDlg(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={() => void saveCustom()}>
            {saving ? "保存中…" : "保存"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function BerryPicker({
  berries,
  onAdd,
}: {
  berries: BerryRow[];
  onAdd: (name: string) => void;
}): JSX.Element {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const filtered = q ? berries.filter((b) => b.name.includes(q)) : berries;
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (ev: MouseEvent): void => {
      const target = ev.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  return (
    <div ref={rootRef} className="item-picker">
      <input
        className="pkt-input w-full"
        placeholder="搜索并添加树果（同种可多个）"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="item-picker-list">
          {filtered.length > 0 ? (
            filtered.map((b) => (
              <div
                key={b.name}
                className="item-picker-opt"
                onClick={() => {
                  onAdd(b.name);
                  setQ("");
                  setOpen(false);
                }}
              >
                {b.name}
              </div>
            ))
          ) : (
            <div className="item-picker-more">未找到匹配的树果</div>
          )}
        </div>
      )}
    </div>
  );
}
