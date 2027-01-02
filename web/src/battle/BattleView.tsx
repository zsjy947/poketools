import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./store";
import { useWorkspace, type ArenaSkin } from "../state/workspace";
import { confirmBox } from "../components/dialog";
import { dexFor } from "../data";
import { FORMAT_CATALOG } from "../data/formats";
import { TimerBar } from "./TimerBar";
import type { StoredBattleRecord } from "./storage";
import { exportShowdown } from "../team/showdown";
import { BattleStagePane } from "./components/stage";
import type { TargetHighlight } from "./components/stage";
import { SideCommandPanel } from "./components/command-panel";
import { ANIM_SPEED_PRESETS } from "./anim";

/**
 * 对战界面（FR-07/08/09）：单人操控双方（双侧指令面板同屏常驻）、仿 Showdown 场地
 * （站位精灵/血条拖影/状态/场地氛围）、招式/换人面板、回合分组日志与内联动画速度控制。
 */
export function BattleView(): JSX.Element {
  const session = useApp((s) => s.session);
  const snapshot = useApp((s) => s.snapshot);
  const aiSide = useApp((s) => s.aiSide);
  const detachSession = useApp((s) => s.detachSession);
  const go = useApp((s) => s.go);
  const finishBattle = useApp((s) => s.finishBattle);
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const format = useApp((s) => s.format);
  const arenaSkin = useWorkspace((s) => s.arenaSkin);
  const setArenaSkin = useWorkspace((s) => s.setArenaSkin);
  const recordedRef = useRef(false);
  const [highlightedTarget, setHighlightedTarget] = useState<TargetHighlight | null>(null);

  useEffect(() => {
    if (session && !snapshot) {
      // 会话快照桥（PreviewPage 已 subscribe，此处兜底重挂）
      session.subscribe((snap) => useApp.getState().pushSnapshot(snap));
    }
  }, [session, snapshot]);

  // 终局记录（FR-10）：seed + 指令序列随日志一并落盘（回放复现三件套）
  useEffect(() => {
    if (snapshot?.phase === "finished" && session && !recordedRef.current) {
      recordedRef.current = true;
      const record: StoredBattleRecord = {
        id: `r-${Date.now()}`,
        formatid: session.formatid,
        playedAt: Date.now(),
        winner: snapshot.winner ?? "未知",
        p1Name: "阵营 A",
        p2Name: "阵营 B",
        // 必须存实局上阵子集（session.battleTeams）：存注册整队会让回放的
        // team 指令命中错误子集，重演状态错位
        p1Team: exportShowdown(session.battleTeams.p1),
        p2Team: exportShowdown(session.battleTeams.p2),
        seed: session.seedUsed ? JSON.stringify(session.seedUsed) : undefined,
        turns: snapshot.turn,
        log: session.deterministicLog(),
        choices: [...session.choiceLog],
      };
      finishBattle(record);
    }
  }, [snapshot?.phase, snapshot?.winner, session, finishBattle, snapshot?.turn]);

  // 新对局开启时复位记录标记
  useEffect(() => {
    recordedRef.current = false;
    setHighlightedTarget(null);
  }, [session]);

  const dex = useMemo(() => dexFor(format?.mod ?? "gen9"), [format]);
  const formatTitle = useMemo(() => {
    if (format && (!session || format.id === session.formatid)) return format.zhName;
    if (!session) return "";
    return FORMAT_CATALOG.find((f) => f.id === session.formatid)?.zhName ?? session.formatid;
  }, [format, session]);

  if (!session || !snapshot) {
    return (
      <div className="page">
        <h1>对战</h1>
        <p className="muted">当前没有进行中的对局。请从主页选择赛制 → 队伍编辑 → 上阵预览开始。</p>
        <button className="primary" onClick={() => go("preview")}>
          前往上阵预览
        </button>
      </div>
    );
  }

  const activePresetId = !settings.animation
    ? "instant"
    : settings.animationSpeed <= 240
      ? "2x"
      : settings.animationSpeed <= 340
        ? "1.5x"
        : "1x";

  const statusText = (() => {
    if (snapshot.phase === "finished") return `已结束 · ${snapshot.winner || "平局"}`;
    const p1Wait = snapshot.pending.includes("p1") && !aiSide.p1;
    const p2Wait = snapshot.pending.includes("p2") && !aiSide.p2;
    if (p1Wait && p2Wait) return "等待双方下令";
    if (p1Wait) return "等待阵营 A 下令";
    if (p2Wait) return "等待阵营 B 下令";
    return "回合结算中…";
  })();

  return (
    <div className="page page-battle">
      <div className="page-head-row battle-head-row">
        <h1>
          对战 · <span className="muted">{formatTitle}</span> · 第 {snapshot.turn} 回合
        </h1>
        <span
          className={"battle-status-pill" + (snapshot.phase === "finished" ? " is-finished" : "")}
        >
          {statusText}
        </span>
        <div className="grow" />
        <label className="b-skin-select" title="切换对战舞台皮肤">
          <span>舞台</span>
          <select
            aria-label="舞台皮肤"
            value={arenaSkin}
            onChange={(e) => setArenaSkin(e.target.value as ArenaSkin)}
          >
            <option value="grass">默认草地</option>
            <option value="stadium">竞技馆</option>
            <option value="paldea">帕底亚太晶场</option>
            <option value="lumiose">密阿雷夜景</option>
          </select>
        </label>
        <div className="speed-seg" role="group" aria-label="动画节奏">
          <span className="speed-seg-lbl">演出</span>
          {ANIM_SPEED_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={activePresetId === p.id ? "on" : ""}
              onClick={() =>
                updateSettings(
                  p.enabled ? { animation: true, animationSpeed: p.speedMs } : { animation: false },
                )
              }
              title={
                p.enabled ? `动画速度 ${p.label}（${p.speedMs}ms/步）` : "瞬间跳过动画（纯信息流）"
              }
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            // 未分出胜负的弃局不入对局记录——明示，避免误触丢局无感知
            if (
              snapshot.phase !== "finished" &&
              !confirmBox("本局尚未分出胜负，结束后不会保存到对局记录。确定结束？", "结束本局")
            ) {
              return;
            }
            detachSession();
            go("preview");
          }}
        >
          结束本局
        </button>
      </div>
      {settings.timers && snapshot.phase !== "finished" && (
        <TimerBar session={session} snapshot={snapshot} />
      )}

      {/* 一屏三栏：左右 = 阵营指令面板占全列高，中列 = 场地（上）+ 日志（下） */}
      <div className="battle-stage">
        <div className="stage-side stage-side-p1">
          <SideCommandPanel
            side="p1"
            snapshot={snapshot}
            dex={dex}
            onHoverTarget={setHighlightedTarget}
          />
        </div>
        <div className="stage-mid">
          <BattleStagePane
            snapshot={snapshot}
            session={session}
            dex={dex}
            animation={settings.animation}
            animationSpeed={settings.animationSpeed}
            highlightedTarget={highlightedTarget}
          />
        </div>
        <div className="stage-side stage-side-p2">
          <SideCommandPanel
            side="p2"
            snapshot={snapshot}
            dex={dex}
            onHoverTarget={setHighlightedTarget}
          />
        </div>
      </div>
    </div>
  );
}
