/* 剑盾咖喱图鉴页（复用 PageHero / FilterBar / SearchInput / EmptyState） */
import { useEffect, useMemo, useState } from "react";
import { fetchCurries, type CurryRow } from "../data/api";
import { EmptyState, FilterBar, PageHero, SearchInput } from "../components/PageChrome";
import { Badge } from "../components/ui";

export function CurryPage(): JSX.Element {
  const [loading, setLoading] = useState(true);
  const [list, setList] = useState<CurryRow[]>([]);
  const [q, setQ] = useState("");
  const [ingredient, setIngredient] = useState("");

  useEffect(() => {
    fetchCurries()
      .then((r) => setList(r))
      .finally(() => setLoading(false));
  }, []);

  const ingredients = useMemo(
    () => [...new Set(list.map((c) => c.key_ingredient).filter(Boolean))].sort(),
    [list],
  );
  const filtered = list.filter(
    (c) =>
      (!q || c.name.includes(q) || c.key_ingredient.includes(q)) &&
      (!ingredient || c.key_ingredient === ingredient),
  );
  const activeFilters = (q ? 1 : 0) + (ingredient ? 1 : 0);

  /* 同组咖喱共享组图：组名 = 去掉口味前缀后的名字 */
  function familyName(name: string): string {
    return name.replace(/^(辣味|涩味|甜味|苦味|酸味)/, "");
  }
  function curryImg(c: CurryRow): string {
    return "/assets/curry_" + encodeURIComponent(familyName(c.name) + " SWSH.png");
  }

  return (
    <div className={"pkt-page" + (loading ? " loading" : "")}>
      <div className="page-head">
        <span className="page-title">咖喱图鉴</span>
        <Badge tone="warn">剑／盾</Badge>
        <span className="muted-13">露营咖喱 · 收集全部 151 种解锁奖励</span>
      </div>

      <PageHero src="/assets/curry_hero.jpg" alt="露营咖喱图鉴" />

      <div className="pkt-alert info">
        <b>咖喱等级与奖励</b>
        <div>
          与宝可梦一起露营制作咖喱。咖喱等级由食材与宝可梦的好感度决定（★★~★★★★★）；大份咖喱能让宝可梦回复更多。收集咖喱图鉴达到一定数量可在集汇空地的咖喱店主处获得奖励。
        </div>
      </div>

      <FilterBar
        activeCount={activeFilters}
        onReset={() => {
          setQ("");
          setIngredient("");
        }}
        rightSlot={
          <span className="muted-13">
            {filtered.length} / {list.length} 种
          </span>
        }
      >
        <SearchInput value={q} onChange={setQ} placeholder="搜索咖喱名/关键食材" width={200} />
        <select
          className="pkt-select"
          style={{ width: 160 }}
          value={ingredient}
          onChange={(e) => setIngredient(e.target.value)}
        >
          <option value="">关键食材</option>
          {ingredients.map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
      </FilterBar>

      <div className="curry-grid">
        {filtered.map((c) => (
          /* U5：flex 纵向——图片区在上可变高（限 max-height），文本块 margin-top:auto 底对齐等高 */
          <div key={c.no} className="curry-card">
            <div className="curry-img-wrap">
              <img
                className="curry-img"
                src={curryImg(c)}
                loading="lazy"
                onError={(e) => ((e.target as HTMLElement).style.display = "none")}
              />
            </div>
            <div className="curry-text">
              <div className="curry-no">#{String(c.no).padStart(3, "0")}</div>
              <div className="curry-name">{c.name}</div>
              <div>
                <Badge tone="neutral">{c.key_ingredient}</Badge>
              </div>
              <div className="curry-desc">{c.desc}</div>
            </div>
          </div>
        ))}
      </div>
      {!loading && !filtered.length && (
        <EmptyState
          text="没有符合条件的咖喱"
          actionLabel={activeFilters > 0 ? "重置筛选" : undefined}
          onAction={() => {
            setQ("");
            setIngredient("");
          }}
        />
      )}
    </div>
  );
}
