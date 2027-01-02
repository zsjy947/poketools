/* 宝可梦详情页：招式表分区（自 DetailPage.tsx 抽离 + 新增招式名称/属性即时筛选） */
import { Fragment, useEffect, useMemo, useState } from "react";
import { TYPE_LIST } from "../../data/api";
import { TypeBadge, MoveClassBadge } from "../../components/badges";
import { SearchInput } from "../../components/PageChrome";

/** 整组升级招式无等级递进（全部 Lv.1/0——进化型整组可随时回忆，如剑盾九尾）：
 *  此时 Lv.1 属「无等级限制」而非起始等级，统一显示横杠避免误导读级路线 */
function levelGroupNoProgression(rows: any[]): boolean {
  return rows.length > 0 && rows.every((r) => !r.recall && (r.level == null || r.level <= 1));
}
function levelCellText(row: any, noProg: boolean): string {
  if (row.recall) return "回忆";
  if (row.evolution) return "进化";
  if (row.level == null) return "—";
  if (row.level <= 1 && noProg) return "—";
  return `Lv.${row.level}`;
}

export function MovesSection({
  moves,
  tab,
  onTabChange,
  gameName,
  isMobile,
  resetKey,
  onShowChains,
}: {
  moves: any;
  tab: string;
  onTabChange: (t: string) => void;
  gameName?: string | undefined;
  isMobile: boolean;
  resetKey: string | number;
  onShowChains: (row: any) => void;
}): JSX.Element {
  const [expandedTm, setExpandedTm] = useState<Record<number, boolean>>({});
  const [expandedMove, setExpandedMove] = useState<Record<number, boolean>>({});
  const [moveQ, setMoveQ] = useState("");
  const [moveType, setMoveType] = useState("");

  useEffect(() => {
    setExpandedTm({});
    setExpandedMove({});
    setMoveQ("");
    setMoveType("");
  }, [resetKey]);

  const rawRows: any[] = useMemo(() => (moves ? moves.groups[tab] || [] : []), [moves, tab]);
  const levelNoProg = useMemo(() => levelGroupNoProgression(rawRows), [rawRows]);
  const rows = useMemo(() => {
    const kw = moveQ.trim().toLowerCase();
    return rawRows.filter((r) => {
      if (moveType && r.type_zh !== moveType) return false;
      if (!kw) return true;
      return (
        String(r.name_zh || "")
          .toLowerCase()
          .includes(kw) ||
        String(r.flavor || "")
          .toLowerCase()
          .includes(kw) ||
        (r.tm || []).some((t2: any) =>
          `${t2.kind}${String(t2.number).padStart(3, "0")}`.toLowerCase().includes(kw),
        )
      );
    });
  }, [rawRows, moveQ, moveType]);

  const toggleTm = (mid: number) => setExpandedTm((s) => ({ ...s, [mid]: !s[mid] }));
  const toggleMove = (mid: number) => setExpandedMove((s) => ({ ...s, [mid]: !s[mid] }));

  return (
    <div className="block" id="sec-moves">
      <h3>招式表{gameName ? `（${gameName}）` : ""}</h3>
      {moves ? (
        <>
          <div className="pkt-tabs">
            {moves.tabs.map((t: any) => (
              <button
                key={t.key}
                type="button"
                className={"pkt-tab" + (tab === t.key ? " on" : "")}
                onClick={() => onTabChange(t.key)}
              >
                {t.label} ({(moves.groups[t.key] || []).length})
              </button>
            ))}
          </div>

          {rawRows.length > 0 && (
            <div className="moves-toolbar">
              <SearchInput
                value={moveQ}
                onChange={setMoveQ}
                placeholder="筛选招式名 / 编号 / 效果…"
              />
              <select
                className="pkt-select"
                style={{ width: 108 }}
                aria-label="筛选招式属性"
                value={moveType}
                onChange={(e) => setMoveType(e.target.value)}
              >
                <option value="">全部属性</option>
                {TYPE_LIST.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {(moveQ || moveType) && (
                <button
                  type="button"
                  className="pkt-btn pkt-btn-sm link"
                  onClick={() => {
                    setMoveQ("");
                    setMoveType("");
                  }}
                >
                  重置
                </button>
              )}
              <span className="moves-count">
                {rows.length === rawRows.length
                  ? `${rawRows.length} 招`
                  : `${rows.length} / ${rawRows.length} 招`}
              </span>
            </div>
          )}

          {isMobile ? (
            <MovesMobileList
              rows={rows}
              tab={tab}
              levelNoProg={levelNoProg}
              expandedTm={expandedTm}
              expandedMove={expandedMove}
              onToggleTm={toggleTm}
              onToggleMove={toggleMove}
              onChain={onShowChains}
            />
          ) : (
            <div className="pkt-table-wrap" style={{ maxHeight: 480, overflow: "auto" }}>
              <table className="pkt-table pkt-table-sm">
                <thead>
                  <tr>
                    {(tab === "level" || tab === "evolution-recall") && (
                      <th style={{ width: 96 }}>等级</th>
                    )}
                    {tab === "machine" && <th style={{ width: 140 }}>编号</th>}
                    <th style={{ minWidth: 120 }}>招式</th>
                    <th style={{ width: 96 }}>属性</th>
                    <th style={{ width: 76 }}>分类</th>
                    <th style={{ width: 66 }}>威力</th>
                    <th style={{ width: 66 }}>命中</th>
                    <th style={{ width: 60 }}>PP</th>
                    <th style={{ width: 70 }}>优先度</th>
                    {tab === "egg" && <th style={{ width: 120 }}>生蛋链</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row: any) => (
                    <Fragment key={row.move_id}>
                      <tr>
                        {(tab === "level" || tab === "evolution-recall") && (
                          <td>
                            {levelCellText(row, levelNoProg)}
                            {row.mastery != null && row.level != null && !row.evolution && (
                              <span className="mastery">精通+{row.mastery}</span>
                            )}
                          </td>
                        )}
                        {tab === "machine" && (
                          <td>
                            {(row.tm || []).map((t2: any) => (
                              <span
                                key={t2.number}
                                className={
                                  "pkt-chip tm-chip " + (t2.kind === "TR" ? "warning" : "info")
                                }
                                style={{ marginRight: 4 }}
                                onClick={() => toggleTm(row.move_id)}
                              >
                                {t2.kind}
                                {String(t2.number).padStart(3, "0")}
                              </span>
                            ))}
                          </td>
                        )}
                        <td>
                          {row.flavor ? (
                            <span
                              className={
                                "move-name-btn" + (expandedMove[row.move_id] ? " open" : "")
                              }
                              title={row.flavor}
                              onClick={() => toggleMove(row.move_id)}
                            >
                              {row.name_zh}
                              <span className="move-info-dot" aria-hidden="true">
                                {expandedMove[row.move_id] ? "▾" : "▸"}
                              </span>
                            </span>
                          ) : (
                            row.name_zh
                          )}
                        </td>
                        <td>
                          <TypeBadge types={row.type_zh} />
                        </td>
                        <td>
                          <MoveClassBadge cls={row.damage_class} />
                        </td>
                        <td className="num-cell">{row.power ?? "—"}</td>
                        <td className="num-cell">{row.accuracy ?? "—"}</td>
                        <td className="num-cell">{row.pp}</td>
                        <td className="num-cell">
                          {row.priority > 0 ? "+" + row.priority : row.priority}
                        </td>
                        {tab === "egg" && (
                          <td>
                            <button
                              type="button"
                              className="pkt-btn pkt-btn-sm primary-plain"
                              onClick={() => onShowChains(row)}
                            >
                              计算繁殖链
                            </button>
                          </td>
                        )}
                      </tr>
                      {expandedMove[row.move_id] && row.flavor && (
                        <tr className="move-flavor-row">
                          <td colSpan={9}>{row.flavor}</td>
                        </tr>
                      )}
                      {tab === "machine" && expandedTm[row.move_id] && (
                        <tr className="tm-how-row">
                          <td colSpan={9}>
                            <TmHowList tms={row.tm || []} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                  {!rows.length && (
                    <tr>
                      <td
                        colSpan={9}
                        className="empty-hint"
                        style={{ textAlign: "center", padding: 20 }}
                      >
                        {rawRows.length ? "没有匹配的招式" : "本分类无招式记录"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {tab === "egg" && !moves.has_breeding && (
            <div className="empty-hint">当前游戏没有生蛋孵化机制（{gameName || ""}）</div>
          )}
        </>
      ) : (
        <div className="empty-hint">招式表加载中…</div>
      )}
    </div>
  );
}

function TmHowList({ tms }: { tms: any[] }): JSX.Element {
  return (
    <div className="tm-how-list">
      {tms.map((t2: any) => (
        <div key={t2.number} className="tm-how">
          <b>
            {t2.kind} {String(t2.number).padStart(3, "0")}
          </b>
          {t2.how && (
            <>
              <br />
              获取：{t2.how}
            </>
          )}
          {t2.materials && (
            <>
              <br />
              制作材料：{t2.materials}
            </>
          )}
          {!t2.how && !t2.materials && (
            <>
              <br />
              获取方式待补充
            </>
          )}
        </div>
      ))}
      {!tms.length && <div className="tm-how">获取方式待补充</div>}
    </div>
  );
}

/* ---- 手机端招式列表（≤768）：三段式行，替代横向滚动的桌面表格 ---- */
function MovesMobileList({
  rows,
  tab,
  levelNoProg,
  expandedTm,
  expandedMove,
  onToggleTm,
  onToggleMove,
  onChain,
}: {
  rows: any[];
  tab: string;
  levelNoProg: boolean;
  expandedTm: Record<number, boolean>;
  expandedMove: Record<number, boolean>;
  onToggleTm: (moveId: number) => void;
  onToggleMove: (moveId: number) => void;
  onChain: (row: any) => void;
}): JSX.Element {
  const srcLabel = (row: any): string => {
    if (tab === "machine") return "";
    if (tab === "tutor") return "教授";
    if (tab === "egg") return "蛋";
    return levelCellText(row, levelNoProg);
  };
  if (!rows.length) {
    return (
      <div className="empty-hint" style={{ padding: 16 }}>
        没有匹配的招式
      </div>
    );
  }
  return (
    <div className="mvx-list">
      {rows.map((row) => (
        <div key={row.move_id} className="mvx-item">
          <div
            className="mvx-row"
            onClick={() => {
              if (row.flavor) onToggleMove(row.move_id);
            }}
          >
            <span className="mvx-src">
              {tab === "machine" ? (
                (row.tm || []).map((t2: any) => (
                  <button
                    key={t2.number}
                    type="button"
                    className={"pkt-chip tm-chip " + (t2.kind === "TR" ? "warning" : "info")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTm(row.move_id);
                    }}
                  >
                    {t2.kind}
                    {String(t2.number).padStart(3, "0")}
                  </button>
                ))
              ) : (
                <>
                  <span className="mvx-lv">{srcLabel(row)}</span>
                  {row.mastery != null && row.level != null && !row.evolution && (
                    <span className="mvx-mastery">精通+{row.mastery}</span>
                  )}
                </>
              )}
            </span>
            <span className="mvx-main">
              <span className="mvx-name">{row.name_zh}</span>
              <span className="mvx-meta">
                威力 {row.power ?? "—"} · 命中 {row.accuracy ?? "—"} · PP {row.pp}
                {row.priority !== 0 &&
                  ` · 优先${row.priority > 0 ? "+" + row.priority : row.priority}`}
              </span>
              {tab === "egg" && (
                <button
                  type="button"
                  className="mvx-chain"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChain(row);
                  }}
                >
                  计算繁殖链
                </button>
              )}
            </span>
            <span className="mvx-badges">
              <TypeBadge types={row.type_zh} plain />
              <MoveClassBadge cls={row.damage_class} />
            </span>
          </div>
          {expandedMove[row.move_id] && row.flavor && (
            <div className="mvx-flavor">{row.flavor}</div>
          )}
          {tab === "machine" && expandedTm[row.move_id] && <TmHowList tms={row.tm || []} />}
        </div>
      ))}
    </div>
  );
}
