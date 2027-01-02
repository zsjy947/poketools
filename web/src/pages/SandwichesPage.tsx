/* 朱紫三明治食谱页（自 Vue sandwiches.js 迁移；U9 行为等价：食材/调味料逐条添加并设数量） */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  POWER_COLORS,
  POWER_LIST,
  TYPE_LIST,
  createCustomRecipe,
  deleteCustomRecipe,
  fetchCustomRecipes,
  fetchPicnicItems,
  fetchSandwiches,
  type CustomRecipeRow,
  type PicnicItemRow,
  type RecipeItemCounted,
  type SandwichRow,
} from "../data/api";
import { toast } from "../components/toast";
import { Modal } from "../components/dialog";
import { MonoIcon } from "../components/badges";
import { Badge, Button, SegmentedControl } from "../components/ui";
import { useIsMobile } from "../lib/useIsMobile";
import {
  EmptyState,
  FilterBar,
  PageHero,
  SearchInput,
  fmtRecipeItems,
} from "../components/PageChrome";

type RecipeItem = RecipeItemCounted;

export function SandwichesPage(): JSX.Element {
  const [tab, setTab] = useState("recipes");
  const [power, setPower] = useState("");
  const [ptype, setPtype] = useState("");
  const [level, setLevel] = useState(0);
  const [sort, setSort] = useState("no");
  const [q, setQ] = useState("");
  const [list, setList] = useState<SandwichRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [itemKind, setItemKind] = useState("");
  const [itemQ, setItemQ] = useState("");
  const [items, setItems] = useState<PicnicItemRow[]>([]);
  const [customList, setCustomList] = useState<CustomRecipeRow[]>([]);
  const [editorDlg, setEditorDlg] = useState(false);
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();
  const [editor, setEditor] = useState({
    name: "",
    effects: [{ power: "", type: "", level: 1 }],
    ingredients: [] as RecipeItem[],
    seasonings: [] as RecipeItem[],
  });

  const load = useCallback(() => {
    setLoading(true);
    fetchSandwiches({
      power: power || undefined,
      ptype: ptype || undefined,
      level: level || undefined,
      sort,
      q: q || undefined,
    })
      .then((r) => setList(r))
      .finally(() => setLoading(false));
  }, [power, ptype, level, sort, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  useEffect(() => {
    fetchPicnicItems()
      .then(setItems)
      .catch(() => {});
  }, []);

  const loadCustom = useCallback(() => {
    fetchCustomRecipes("scarlet-violet")
      .then(setCustomList)
      .catch(() => setCustomList([]));
  }, []);
  useEffect(() => {
    loadCustom();
  }, [loadCustom]);

  const filteredItems = items.filter(
    (p) => (!itemKind || p.kind === itemKind) && (!itemQ || (p.name || "").includes(itemQ)),
  );

  function openEditor(): void {
    setEditor({
      name: "",
      effects: [{ power: "", type: "", level: 1 }],
      ingredients: [],
      seasonings: [],
    });
    setEditorDlg(true);
  }

  function addItem(list2: RecipeItem[], name: string): RecipeItem[] {
    if (name && !list2.some((x) => x.name === name)) return [...list2, { name, count: 1 }];
    return list2;
  }

  async function saveCustom(): Promise<void> {
    const effects = editor.effects.filter((e) => e.power);
    if (!effects.length || !editor.ingredients.length || !editor.seasonings.length) {
      toast("效果、食材、调味料均为必填", "warning");
      return;
    }
    const totalIng = editor.ingredients.reduce((a, b) => a + b.count, 0);
    if (totalIng > 30) {
      toast("食材总数过多", "warning");
      return;
    }
    setSaving(true);
    try {
      await createCustomRecipe({
        profile_id: 1,
        game: "scarlet-violet",
        name: editor.name,
        effects,
        ingredients: editor.ingredients,
        seasonings: editor.seasonings,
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

  const fmtList = fmtRecipeItems;

  return (
    <div className="pkt-page">
      <div className="page-head">
        <span className="page-title">三明治食谱</span>
        <Badge tone="warn">朱／紫</Badge>
        <span className="muted-13">按食力筛选 · 自由模式可录入自己的配方</span>
      </div>

      <PageHero src="/assets/sandwich_hero.png" alt="三明治食谱" />

      <div className="pkt-tabs">
        <button
          className={"pkt-tab" + (tab === "recipes" ? " on" : "")}
          onClick={() => setTab("recipes")}
        >
          食谱列表
        </button>
        <button
          className={"pkt-tab" + (tab === "items" ? " on" : "")}
          onClick={() => setTab("items")}
        >
          食材与调味料
        </button>
        <button
          className={"pkt-tab" + (tab === "custom" ? " on" : "")}
          onClick={() => setTab("custom")}
        >
          我的食谱 ({customList.length})
        </button>
      </div>

      {tab === "recipes" && (
        <>
          <FilterBar
            activeCount={(power ? 1 : 0) + (ptype ? 1 : 0) + (level ? 1 : 0) + (q ? 1 : 0)}
            onReset={() => {
              setPower("");
              setPtype("");
              setLevel(0);
              setQ("");
            }}
            rightSlot={<span className="muted-13">{list.length} 个食谱</span>}
          >
            <select
              className="pkt-select"
              style={{ width: 130 }}
              value={power}
              onChange={(e) => setPower(e.target.value)}
            >
              <option value="">食力类型</option>
              {POWER_LIST.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              className="pkt-select"
              style={{ width: 110 }}
              value={ptype}
              onChange={(e) => setPtype(e.target.value)}
            >
              <option value="">目标属性</option>
              {TYPE_LIST.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              className="pkt-select"
              style={{ width: 100 }}
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
            >
              <option value={0}>等级</option>
              {[1, 2, 3].map((v) => (
                <option key={v} value={v}>
                  Lv.{v}
                </option>
              ))}
            </select>
            <SegmentedControl
              size="sm"
              ariaLabel="排序方式"
              value={sort}
              onChange={setSort}
              options={[
                { value: "no", label: "按编号" },
                { value: "power", label: "按效果" },
                { value: "level", label: "按等级" },
              ]}
            />
            <SearchInput value={q} onChange={setQ} placeholder="搜索名称/食材" width={180} />
          </FilterBar>
          <div className={"sand-grid" + (loading ? " loading" : "")}>
            {list.map((r) => (
              <div key={r.no} className="sand-card">
                <img
                  className="sand-img"
                  loading="lazy"
                  src={`/assets/sandwiches/sandwich_${String(r.no).padStart(3, "0")}.webp`}
                  onError={(e) => ((e.target as HTMLElement).style.display = "none")}
                />
                <h4>
                  <span className="no">#{r.no}</span>
                  {r.name}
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
                  <b>食材：</b>
                  {r.ingredients || "—"}
                </div>
                <div className="ing">
                  <b>调味料：</b>
                  {r.seasonings || "—"}
                </div>
                <div className="ing">
                  <b>获得：</b>
                  {r.how || "—"}
                </div>
              </div>
            ))}
          </div>
          {!loading && !list.length && (
            <EmptyState
              text="没有符合条件的三明治食谱"
              actionLabel={power || ptype || level || q ? "重置筛选" : undefined}
              onAction={() => {
                setPower("");
                setPtype("");
                setLevel(0);
                setQ("");
              }}
            />
          )}
        </>
      )}

      {tab === "items" && (
        <>
          <div className="page-head">
            <SegmentedControl
              size="sm"
              ariaLabel="筛选分类"
              value={itemKind}
              onChange={setItemKind}
              options={[
                { value: "", label: "全部" },
                { value: "食材", label: "食材" },
                { value: "调味料", label: "调味料" },
              ]}
            />
            <input
              className="pkt-input"
              style={{ width: 160 }}
              placeholder="搜索"
              value={itemQ}
              onChange={(e) => setItemQ(e.target.value)}
            />
            <div className="spacer" />
            <span className="muted-13">{filteredItems.length} 项</span>
          </div>
          {isMobile ? (
            /* 手机端列表卡：分类与名称固定两行（桌面表格窄屏挤压会一会一行一会两行） */
            <div className="sif-items">
              {filteredItems.map((row) => (
                <div key={row.no_rowid} className="sif-item">
                  <div className="sif-item-top">
                    <span className={"pkt-chip " + (row.kind === "调味料" ? "warning" : "success")}>
                      {row.kind}
                    </span>
                    <span className="sif-item-price">{row.price ? `￥${row.price}` : ""}</span>
                  </div>
                  <div className="sif-item-name">{row.name}</div>
                  <div className="sif-item-desc">{row.desc}</div>
                  <div className="sif-item-how">获得：{row.how || "待补充"}</div>
                </div>
              ))}
              {!filteredItems.length && (
                <div className="empty-hint" style={{ padding: 24 }}>
                  没有符合条件的条目
                </div>
              )}
            </div>
          ) : (
            <div className="pkt-table-wrap" style={{ maxHeight: 520 }}>
              <table className="pkt-table pkt-table-sm">
                <thead>
                  <tr>
                    <th style={{ minWidth: 130 }}>名称</th>
                    <th style={{ minWidth: 320 }}>说明</th>
                    <th style={{ minWidth: 200 }}>获得方式</th>
                    <th style={{ width: 90 }}>价格</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((row) => (
                    <tr key={row.no_rowid}>
                      <td>
                        <b>{row.name}</b>
                        <span
                          className={"pkt-chip " + (row.kind === "调味料" ? "warning" : "success")}
                          style={{ marginLeft: 6 }}
                        >
                          {row.kind}
                        </span>
                      </td>
                      <td>{row.desc}</td>
                      <td>{row.how || "待补充"}</td>
                      <td>{row.price ? `￥${row.price}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === "custom" && (
        <>
          <div className="page-head">
            <span className="muted-13">自由模式配方记录（效果/食材/调味料必填）</span>
            <div className="spacer" />
            <Button variant="primary" size="sm" onClick={openEditor}>
              ＋ 录入食谱
            </Button>
          </div>
          {customList.length ? (
            <div className="sand-grid">
              {customList.map((r) => (
                <div key={r.id} className="sand-card custom">
                  <h4>
                    <MonoIcon name="sandwich" size={18} /> {r.name}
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
                    {r.effects.map((e: any, i: number) => (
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
                    <b>食材：</b>
                    {fmtList(r.ingredients)}
                  </div>
                  <div className="ing">
                    <b>调味料：</b>
                    {fmtList(r.seasonings)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-hint" style={{ padding: 30 }}>
              还没有自定义食谱，点击右上角「录入食谱」开始记录
            </div>
          )}
        </>
      )}

      <Modal
        open={editorDlg}
        title="录入自定义食谱"
        width={560}
        onClose={() => setEditorDlg(false)}
      >
        <div className="pkt-form">
          <div className="pkt-form-row">
            <span className="lbl">名称</span>
            <input
              className="pkt-input flex1"
              placeholder="可选，如「闪光猎手三明治」"
              maxLength={24}
              value={editor.name}
              onChange={(e) => setEditor({ ...editor, name: e.target.value })}
            />
          </div>
          <div className="pkt-form-row">
            <span className="lbl">效果</span>
            <div className="flex1">
              {editor.effects.map((e2, i) => (
                <div key={i} className="fld-row">
                  <select
                    className={"pkt-select" + (e2.power ? "" : " unset")}
                    style={{ width: 110 }}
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
                    <option value="">选择食力</option>
                    {POWER_LIST.map((p) => (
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
                      删除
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
                ＋ 添加效果
              </Button>
            </div>
          </div>

          {(
            [
              ["ingredients", "食材"],
              ["seasonings", "调味料"],
            ] as const
          ).map(([key, label]) => (
            <div className="pkt-form-row" key={key}>
              <span className="lbl">{label}</span>
              <div className="flex1">
                <ItemPicker
                  options={items.filter((p) => p.kind === label).map((p) => p.name)}
                  placeholder={`搜索并添加${label}`}
                  onAdd={(name) => setEditor({ ...editor, [key]: addItem(editor[key], name) })}
                />
                {editor[key].map((it, i) => (
                  <div key={it.name} className="qty-row">
                    <span className="qty-name">{it.name}</span>
                    <input
                      type="number"
                      className="pkt-input w96"
                      min={1}
                      max={99}
                      value={it.count}
                      onChange={(ev) =>
                        setEditor({
                          ...editor,
                          [key]: editor[key].map((x, j) =>
                            j === i ? { ...x, count: Number(ev.target.value) } : x,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() =>
                        setEditor({ ...editor, [key]: editor[key].filter((_, j) => j !== i) })
                      }
                    >
                      删除
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ))}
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

/* 搜索添加选择器（替代 el-select :model-value=null + @change 一次性添加） */
function ItemPicker({
  options,
  placeholder,
  onAdd,
}: {
  options: string[];
  placeholder: string;
  onAdd: (name: string) => void;
}): JSX.Element {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const filtered = useMemo(
    () => (q ? options.filter((x) => x.includes(q)) : options),
    [options, q],
  );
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
        placeholder={placeholder}
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
      />
      {open && filtered.length > 0 && (
        <div className="item-picker-list">
          {filtered.slice(0, 40).map((name) => (
            <div
              key={name}
              className="item-picker-opt"
              onClick={() => {
                onAdd(name);
                setQ("");
                setOpen(false);
              }}
            >
              {name}
            </div>
          ))}
          {filtered.length > 40 && (
            <div className="item-picker-more">…共 {filtered.length} 项，输入关键词缩小范围</div>
          )}
        </div>
      )}
    </div>
  );
}
