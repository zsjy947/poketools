/* 宝可梦详情页：属性相性卡（抗击面 / 攻击面，地区详情与全国详情共用） */
import { useMemo, useState } from "react";
import { TypeBadge } from "../../components/badges";
import { defenseGroups, attackGroups, effClass } from "./typechart";

export function TypeEffectivenessCard({ id, types }: { id?: string; types: string }): JSX.Element {
  const [effMode, setEffMode] = useState<"defend" | "attack">("defend");
  const myTypes = useMemo(() => (types || "").split(",").filter(Boolean), [types]);
  const effGroups = useMemo(() => defenseGroups(myTypes), [myTypes]);

  return (
    <div className="block" id={id}>
      <div className="page-head" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>属性相性</h3>
        <div className="pkt-radio-group">
          <button
            type="button"
            className={"pkt-radio" + (effMode === "defend" ? " on" : "")}
            onClick={() => setEffMode("defend")}
          >
            抗击面
          </button>
          <button
            type="button"
            className={"pkt-radio" + (effMode === "attack" ? " on" : "")}
            onClick={() => setEffMode("attack")}
          >
            攻击面
          </button>
        </div>
      </div>
      {effMode === "defend" ? (
        effGroups ? (
          <div className="eff-groups">
            {effGroups.map((g) => (
              <div key={g.m} className="eff-group">
                <span className={"eff-m " + effClass(g.m)}>×{g.m}</span>
                <div className="eff-types">
                  {g.types.map((t) => (
                    <TypeBadge key={t} types={t} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-hint">待补充</div>
        )
      ) : (
        <>
          {myTypes.map((t: string) => (
            <div key={t} className="eff-group atk-group">
              {/* U6：攻击面属性徽章固定宽 70px 内容居中 */}
              <span className="eff-m atk-src">⚔ {t}</span>
              <div className="eff-atk-list">
                {attackGroups(t).map((g) => (
                  <span key={g.m} className="eff-inline">
                    <span className={"eff-m " + effClass(g.m)}>×{g.m}</span>
                    <div className="eff-types">
                      {g.types.map((t2) => (
                        <TypeBadge key={t2} types={t2} plain />
                      ))}
                    </div>
                  </span>
                ))}
              </div>
            </div>
          ))}
          {!myTypes.length && <div className="empty-hint">待补充</div>}
        </>
      )}
    </div>
  );
}
