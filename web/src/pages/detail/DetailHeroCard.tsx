/* 宝可梦详情页：头部英雄卡（地区详情与全国详情共用，主属性色调顶部细条 + 收集切换） */
import type { CSSProperties, ReactNode } from "react";
import { TypeBadge } from "../../components/badges";
import { PokeImg, EvBadges } from "../../components/pokedex";
import { genderRatioText } from "../../components/format";
import { Button, Popover } from "../../components/ui";

export function DetailHeroCard({
  variant,
  id,
  species,
  curForm,
  curEv,
  caught,
  onToggleCaught,
  extraFooter,
  onSendToCalc,
  onAddToBattle,
}: {
  variant: "regional" | "national";
  id: string;
  species: any;
  curForm: any;
  curEv: Record<string, number>;
  caught?: boolean;
  onToggleCaught?: () => void;
  extraFooter?: ReactNode;
  onSendToCalc?: ((side: "atk" | "dfd") => void) | undefined;
  onAddToBattle?: ((team: "A" | "B") => void) | undefined;
}): JSX.Element {
  const firstType = String(curForm?.types || "")
    .split(",")
    .filter(Boolean)[0];
  const accentStyle = firstType
    ? ({ "--hero-accent": `var(--type-${firstType})` } as CSSProperties)
    : undefined;
  const artSize = variant === "national" ? 192 : 176;

  return (
    <div className={variant === "national" ? "nd-hero" : "detail-head"} id={id} style={accentStyle}>
      <div className="detail-art">
        <PokeImg formId={curForm.id} size={artSize} />
      </div>
      <div className="meta">
        <div className="names">
          <h2>{species.name_zh}</h2>
          <span className="en">{species.name_en}</span>
          <span className={variant === "national" ? "en ndex" : "en ndex-num"}>
            #{String(species.id).padStart(4, "0")}
          </span>
          {Boolean(species.is_legendary) && <span className="pkt-chip rare-legendary">传说</span>}
          {Boolean(species.is_mythical) && <span className="pkt-chip rare-mythical">幻之</span>}
          {onToggleCaught && (
            <button
              type="button"
              className={"detail-catch-btn" + (caught ? " caught" : "")}
              onClick={onToggleCaught}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
                {caught && <path d="M2 12a10 10 0 0 1 20 0Z" fill="currentColor" />}
                <line x1="2" y1="12" x2="9" y2="12" stroke="currentColor" strokeWidth="2" />
                <line x1="15" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="2" />
                <circle
                  cx="12"
                  cy="12"
                  r="3"
                  fill={caught ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
              <span>{caught ? "已收集" : "未收集"}</span>
            </button>
          )}
        </div>
        <div className="nd-hero-tags">
          <TypeBadge types={curForm.types} />
          {species.genus_zh && <span className="pkt-chip">{species.genus_zh}</span>}
          {species.shape_zh && <span className="pkt-chip">{species.shape_zh}</span>}
          {species.egg_groups && species.egg_groups !== "未发现" && (
            <span className="pkt-chip">{species.egg_groups}</span>
          )}
        </div>
        <div className="kv">
          <span>
            <b>捕获率：</b>
            {species.capture_rate}
          </span>
          {genderRatioText(species.gender_rate) && (
            <span>
              <b>性别比：</b>
              {genderRatioText(species.gender_rate)}
            </span>
          )}
          <span>
            <b>身高/体重：</b>
            {(curForm.height / 10).toFixed(1)}m / {(curForm.weight / 10).toFixed(1)}kg
          </span>
          <span style={{ display: "inline-flex", alignItems: "center" }}>
            <b>击倒努力值：</b>
            <EvBadges ev={curEv} />
          </span>
        </div>
        {extraFooter}
        {(onSendToCalc || onAddToBattle) && (
          <div className="dhub-hero-actions">
            {onSendToCalc && (
              <Popover
                ariaLabel="发往伤害计算器"
                trigger={
                  <Button size="sm" variant="secondary">
                    发往伤害计算器 ▾
                  </Button>
                }
              >
                {(close) => (
                  <div className="dhub-pop-menu">
                    <div className="dhub-pop-title">选择计算器位置</div>
                    <button
                      type="button"
                      className="dhub-pop-item"
                      onClick={() => {
                        close();
                        onSendToCalc("atk");
                      }}
                    >
                      <span>左侧（攻击方）</span>
                      <span className="dhub-pop-sub">A</span>
                    </button>
                    <button
                      type="button"
                      className="dhub-pop-item"
                      onClick={() => {
                        close();
                        onSendToCalc("dfd");
                      }}
                    >
                      <span>右侧（防守方）</span>
                      <span className="dhub-pop-sub">D</span>
                    </button>
                  </div>
                )}
              </Popover>
            )}
            {onAddToBattle && (
              <Popover
                ariaLabel="加入模拟对战队伍"
                trigger={
                  <Button size="sm" variant="default">
                    加入模拟对战队伍 ▾
                  </Button>
                }
              >
                {(close) => (
                  <div className="dhub-pop-menu">
                    <div className="dhub-pop-title">选择对战阵营</div>
                    <button
                      type="button"
                      className="dhub-pop-item"
                      onClick={() => {
                        close();
                        onAddToBattle("A");
                      }}
                    >
                      <span>阵营 A</span>
                      <span className="dhub-pop-sub">队伍 1</span>
                    </button>
                    <button
                      type="button"
                      className="dhub-pop-item"
                      onClick={() => {
                        close();
                        onAddToBattle("B");
                      }}
                    >
                      <span>阵营 B</span>
                      <span className="dhub-pop-sub">队伍 2</span>
                    </button>
                  </div>
                )}
              </Popover>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
