/**
 * 单只宝可梦属性抗击面卡片（队伍编辑器内实时联动当前物种 / 特性 / 太晶属性）。
 * 样式类名（.b-mon-def-*）严格作用域于 .battle-section，由 battle.css 统一承接。
 */
import { useEffect, useMemo, useState } from "react";
import { TypeBadge } from "../../components/badges";
import { computeMonDefenseGroups } from "../data/coverage";

function multToneClass(mult: number): string {
  if (mult >= 4) return "is-4x";
  if (mult >= 2) return "is-2x";
  if (mult > 1) return "is-125x";
  if (mult === 0) return "is-0x";
  if (mult <= 0.25) return "is-025x";
  return "is-05x";
}

export function MonDefenseCard({
  speciesTypesZh,
  abilityId,
  abilityZh,
  teraTypeZh,
}: {
  speciesTypesZh: string[];
  abilityId: string;
  abilityZh?: string | undefined;
  teraTypeZh?: string | undefined;
}): JSX.Element {
  const canPreviewTera = Boolean(teraTypeZh && teraTypeZh !== "星晶");
  const [previewTera, setPreviewTera] = useState(false);

  useEffect(() => {
    if (!canPreviewTera && previewTera) {
      setPreviewTera(false);
    }
  }, [canPreviewTera, previewTera]);

  const activeTypes = useMemo(() => {
    if (previewTera && canPreviewTera && teraTypeZh) return [teraTypeZh];
    return speciesTypesZh;
  }, [previewTera, canPreviewTera, teraTypeZh, speciesTypesZh]);

  const groups = useMemo(
    () => computeMonDefenseGroups(activeTypes, abilityId),
    [activeTypes, abilityId],
  );

  return (
    <section className="b-mon-def-card" aria-label="单只属性抗击面">
      <div className="b-mon-def-head">
        <div className="b-mon-def-title-row">
          <span className="b-mon-def-title">单只属性抗击面</span>
          <span className="b-mon-def-types">
            {activeTypes.map((t) => (
              <TypeBadge key={t} types={t} plain />
            ))}
          </span>
          {abilityZh && <span className="b-mon-def-ability muted">特性：{abilityZh}</span>}
        </div>
        {canPreviewTera && teraTypeZh && (
          <div className="b-mon-def-toggle" role="group" aria-label="属性预览切换">
            <button
              type="button"
              className={!previewTera ? "on" : ""}
              onClick={() => setPreviewTera(false)}
            >
              原属性
            </button>
            <button
              type="button"
              className={previewTera ? "on" : ""}
              onClick={() => setPreviewTera(true)}
            >
              太晶·{teraTypeZh}
            </button>
          </div>
        )}
      </div>

      <div className="b-mon-def-rows">
        {groups.map((g) => (
          <div key={g.mult} className="b-mon-def-row">
            <span className={`b-mon-def-mult ${multToneClass(g.mult)}`}>{g.label}</span>
            <div className="b-mon-def-badges">
              {g.entries.map((e) => (
                <span
                  key={e.type}
                  className="b-mon-def-entry"
                  title={e.abilityTag ? `${e.type}：受特性「${e.abilityTag}」影响` : undefined}
                >
                  <TypeBadge types={e.type} plain />
                  {e.abilityTag && <span className="b-mon-def-abtag">{e.abilityTag}</span>}
                </span>
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && (
          <div className="b-mon-def-empty muted">全部 18 属性均为 ×1 等倍</div>
        )}
      </div>
    </section>
  );
}
