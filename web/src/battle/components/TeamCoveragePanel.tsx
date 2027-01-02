/**
 * 队伍联防覆盖度折叠面板（18 属性受击弱点 / 抗性 / 免疫热力图 + 共同弱点预警）。
 * 样式类名（.b-cov-*）由 battle.css 统一承接。
 */
import { useMemo, useState } from "react";
import type { PokemonSet } from "../../engine-adapter";
import { Badge } from "../../components/ui";
import { computeTeamCoverage, type CoverageDexLike, type TypeCoverageRow } from "../data/coverage";

function formatMult(mult: number): string {
  if (mult === 0) return "0×";
  if (mult === 0.25) return "¼×";
  if (mult === 0.5) return "½×";
  if (mult === 1.25) return "1.25×";
  return `${mult}×`;
}

function buildTooltip(row: TypeCoverageRow): string {
  if (row.members.length === 0) return `${row.type}：全队均为 1× 等倍`;
  const lines = row.members.map(
    (m) => `${m.nameZh} ${formatMult(m.mult)}${m.abilityTag ? `（${m.abilityTag}）` : ""}`,
  );
  return `${row.type} 受击明细：\n${lines.join("\n")}`;
}

export function TeamCoveragePanel({
  sets,
  dex,
}: {
  sets: ReadonlyArray<PokemonSet>;
  dex: CoverageDexLike;
}): JSX.Element {
  const [open, setOpen] = useState(sets.length > 0);
  const rows = useMemo(() => computeTeamCoverage(sets, dex), [sets, dex]);
  const dangerRows = useMemo(() => rows.filter((r) => r.danger), [rows]);

  return (
    <section className="b-cov-card" aria-label="队伍联防覆盖度">
      <button
        type="button"
        className="b-cov-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="b-cov-title">18 属性联防覆盖度</span>
        {sets.length === 0 ? (
          <Badge tone="neutral" size="sm">
            暂无队员
          </Badge>
        ) : dangerRows.length > 0 ? (
          <Badge tone="danger" size="sm">
            高危弱点 {dangerRows.length} 项
          </Badge>
        ) : (
          <Badge tone="success" size="sm">
            联防均衡
          </Badge>
        )}
        <span className="acc-arrow">{open ? "⌄" : "›"}</span>
      </button>

      {open && (
        <div className="b-cov-body">
          {sets.length === 0 ? (
            <p className="muted b-cov-empty">
              添加至少 1 只宝可梦后自动分析队伍 18 属性弱点与抗性。
            </p>
          ) : (
            <>
              {dangerRows.length > 0 && (
                <div className="b-cov-alerts" role="alert">
                  <b>共同弱点预警：</b>
                  {dangerRows.map((r) => (
                    <span key={r.type} className="b-cov-alert-chip">
                      {r.type}（{r.weakCount}弱{r.weak4xCount > 0 ? `，${r.weak4xCount}四倍弱` : ""}{" "}
                      / {r.resistCount > 0 ? `${r.resistCount}抗` : ""}
                      {r.resistCount > 0 && r.immuneCount > 0 ? "，" : ""}
                      {r.immuneCount > 0 ? `${r.immuneCount}免` : ""}
                      {r.resistCount + r.immuneCount === 0 ? "0抗" : ""}）
                    </span>
                  ))}
                </div>
              )}

              <div className="b-cov-grid">
                {rows.map((row) => {
                  const toneClass = row.danger
                    ? "is-danger"
                    : row.weakCount >= 2 && row.weakCount > row.resistCount + row.immuneCount
                      ? "is-warn"
                      : row.resistCount + row.immuneCount > row.weakCount
                        ? "is-safe"
                        : "";
                  return (
                    <div
                      key={row.type}
                      className={`b-cov-cell${toneClass ? " " + toneClass : ""}`}
                      title={buildTooltip(row)}
                    >
                      <div className="b-cov-type">
                        <span
                          className="b-cov-type-dot"
                          style={{ backgroundColor: `var(--type-${row.type})` }}
                          aria-hidden="true"
                        />
                        <span>{row.type}</span>
                      </div>
                      <div className="b-cov-nums">
                        <span className={row.weakCount > 0 ? "is-weak" : ""}>
                          {row.weakCount}弱
                        </span>
                        {row.weak4xCount > 0 && (
                          <span className="is-weak4x">{row.weak4xCount}四倍弱</span>
                        )}
                        <span className={row.resistCount > 0 ? "is-res" : ""}>
                          {row.resistCount}抗
                        </span>
                        {row.immuneCount > 0 && <span className="is-imm">{row.immuneCount}免</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
