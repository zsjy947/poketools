/**
 * 对战回放（M4 P3）：
 * - 本局记录（含 seed + choices）：确定性复现——同种子同队伍新建 session，按提交序
 *   重放指令，引擎逐步结算驱动 BattleStagePane（舞台演出/悬浮框/倒计时全部复用）；
 * - 官方日志导入（无 choices）：日志揭示模式——按回合步进展开记录日志（TurnLogView），
 *   舞台区不重演（无引擎重放数据）；
 * - 播放器：播放/暂停、逐回合步进、回合进度条、倍速（复用设置页动画速度）。
 * 只读：不呈现任何指令面板。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { BattleSession } from "../../engine-adapter";
import type { SessionSnapshot } from "../../engine-adapter";
import type { StoredBattleRecord } from "../storage";
import { ReplayFeedController } from "../replay-feed";
import { importShowdown } from "../../team/showdown";
import { dexFor } from "../../data";
import { FORMAT_CATALOG } from "../../data/formats";
import { BattleStagePane } from "../components/stage";
import { ANIM_SPEED_PRESETS } from "../anim";
import { turnGroups, TurnLogView } from "../turnLog";

/** 记录的最大回合（进度条上界：choices 模式按指令回合，日志模式按分组数） */
function maxTurnOf(record: StoredBattleRecord): number {
  if (record.choices?.length) {
    return Math.max(record.turns, ...record.choices.map((c) => c.turn), 1);
  }
  const groups = turnGroups(record.log);
  return Math.max(1, ...groups.map((g) => g.turn ?? 0));
}

/** formatid（如 gen9vgc2025regi）→ mod（gen9） */
function modOf(formatid: string): string {
  const m = /^(gen\d+)/.exec(formatid);
  return m ? m[1]! : "gen9";
}

export function ReplayPage(): JSX.Element {
  const record = useApp((s) => s.replayRecord);
  const closeReplay = useApp((s) => s.closeReplay);
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const format = useApp((s) => s.format);

  const hasSim = !!(record?.seed && record?.choices?.length);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [session, setSession] = useState<BattleSession | null>(null);
  const [curTurn, setCurTurn] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [stagePlaying, setStagePlaying] = useState(false);
  const [resetKey, setResetKey] = useState(0); // 重播/向后跳转 = 重建复现会话（引擎不可回退）
  const feedRef = useRef(new ReplayFeedController()); // 指令推进状态机（世代失效防旧循环触碰新会话游标）
  const curTurnRef = useRef(0); // curTurn 镜像：seek/播放循环直读，避免副作用入 setState updater
  const rebuildTargetRef = useRef<number | null>(null); // 重建后待直灌到的目标回合

  const applyTurn = useCallback((n: number) => {
    curTurnRef.current = n;
    setCurTurn(n);
  }, []);

  const maxTurn = useMemo(() => (record ? maxTurnOf(record) : 0), [record]);
  const dex = useMemo(
    () => dexFor(record ? modOf(record.formatid) : (format?.mod ?? "gen9")),
    [record, format],
  );

  // 建立/销毁复现会话（仅 choices 模式）
  useEffect(() => {
    if (!record || !hasSim) return;
    const p1 = importShowdown(record.p1Team);
    const p2 = importShowdown(record.p2Team);
    const seed = JSON.parse(record.seed!) as [number, number, number, number];
    if (!p1 || !p2) return;
    const session = new BattleSession({
      formatid: record.formatid,
      teams: { p1, p2 },
      seed,
      names: { p1: record.p1Name, p2: record.p2Name },
    });
    const epoch = feedRef.current.reset();
    applyTurn(rebuildTargetRef.current ?? 0);
    setSnapshot(null);
    setSession(session);
    session.subscribe(setSnapshot);
    void session.start().then(() => {
      // 向后跳转触发的重建：会话就绪后直灌到目标回合（0 回合重建则留在起点）
      if (feedRef.current.epochNow !== epoch) return;
      const target = rebuildTargetRef.current;
      rebuildTargetRef.current = null;
      if (target != null) void feedRef.current.feed(session, record.choices!, target, epoch);
    });
    return () => {
      feedRef.current.invalidate();
      session.destroy();
      setSession(null);
    };
  }, [record, hasSim, resetKey, applyTurn]);

  /** 消费 choices 直到目标回合（含）——并发推进目标合流见 ReplayFeedController。 */
  const feedTo = useCallback(
    (upToTurn: number) => {
      const s = session;
      const choices = record?.choices;
      if (!s || !choices) return;
      return feedRef.current.feed(s, choices, upToTurn, feedRef.current.epochNow);
    },
    [record, session],
  );

  // 播放循环：等待当前回合舞台演出播完，再停顿一个呼吸节拍推进下一回合（避免慢速演出被下回合打断）
  useEffect(() => {
    if (!playing || !hasSim || stagePlaying) return;
    const beat = settings.animation
      ? Math.max(420, Math.round(settings.animationSpeed * 1.4))
      : 450;
    const t = window.setTimeout(() => {
      const next = curTurnRef.current + 1;
      if (next > maxTurn) {
        setPlaying(false);
        return;
      }
      applyTurn(next);
      void feedTo(next);
    }, beat);
    return () => window.clearTimeout(t);
  }, [
    playing,
    hasSim,
    stagePlaying,
    curTurn,
    maxTurn,
    settings.animation,
    settings.animationSpeed,
    feedTo,
    applyTurn,
  ]);

  /** 统一跳转：前进走单调 feed；向后跳转引擎不可回卷 = 重建会话后直灌到目标回合 */
  const seek = useCallback(
    (turn: number) => {
      setPlaying(false);
      const next = Math.max(0, Math.min(maxTurn, turn));
      if (hasSim && next < curTurnRef.current) {
        rebuildTargetRef.current = next > 0 ? next : null;
        applyTurn(next);
        setResetKey((k) => k + 1);
        return;
      }
      applyTurn(next);
      if (hasSim && next > curTurnRef.current) void feedTo(next);
    },
    [applyTurn, feedTo, hasSim, maxTurn],
  );
  const step = useCallback(
    (delta: number) => {
      seek(curTurnRef.current + delta);
    },
    [seek],
  );
  const jumpTo = useCallback(
    (turn: number) => {
      seek(turn);
    },
    [seek],
  );

  const done = curTurn >= maxTurn;

  // 回放快捷键：←/→ 切换回合，空格 播放/暂停（无条件调用 hook，无记录时早退）
  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === " ") {
        e.preventDefault();
        if (curTurnRef.current >= maxTurn) jumpTo(0);
        else setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [record, maxTurn, step, jumpTo]);

  if (!record) {
    return (
      <div className="page">
        <h1>回放</h1>
        <p className="muted">没有可回放的对局记录。</p>
        <button onClick={closeReplay}>返回记录</button>
      </div>
    );
  }

  const formatTitle =
    FORMAT_CATALOG.find((f) => f.id === record.formatid)?.zhName ?? record.formatid;
  const activePresetId = !settings.animation
    ? "instant"
    : settings.animationSpeed <= 240
      ? "2x"
      : settings.animationSpeed <= 340
        ? "1.5x"
        : "1x";

  return (
    <div className="page page-replay">
      <div className="page-head-row">
        <h1>
          回放 · <span className="muted">{formatTitle}</span> · 第 {curTurn}/{maxTurn} 回合
          {!hasSim && <span className="muted">（日志揭示模式：该记录无指令序列，不重演舞台）</span>}
        </h1>
        <div className="grow" />
        <button onClick={closeReplay}>返回记录</button>
      </div>

      {/* 播放器控制条 */}
      <div className="replay-controls">
        <button className="mini" onClick={() => step(-1)} disabled={curTurn <= 0}>
          ◀ 上一回合
        </button>
        <button
          className="primary"
          onClick={() => (done ? jumpTo(0) : setPlaying((p) => !p))}
          title={hasSim ? "空格键切换播放/暂停" : "旧记录/官方日志无指令序列，仅逐回合步进日志"}
        >
          {done ? "↺ 重播" : playing ? "⏸ 暂停" : "▶ 播放"}
        </button>
        <button className="mini" onClick={() => step(1)} disabled={done}>
          下一回合 ▶
        </button>
        <input
          type="range"
          min={0}
          max={maxTurn}
          value={curTurn}
          onChange={(e) => jumpTo(Number(e.target.value))}
          style={{ flex: 1 }}
        />
        <div className="speed-seg" role="group" aria-label="回放倍速">
          {ANIM_SPEED_PRESETS.filter((p) => p.enabled).map((p) => (
            <button
              key={p.id}
              type="button"
              className={activePresetId === p.id ? "on" : ""}
              onClick={() => updateSettings({ animation: true, animationSpeed: p.speedMs })}
            >
              {p.label}
            </button>
          ))}
        </div>
        <span className="muted">
          {record.winner} · {record.turns} 回合
        </span>
      </div>

      {hasSim ? (
        /* 舞台容器常驻（宽度稳定）：会话重建期间 BattleStagePane 短暂缺席时占位仍在
           同一列内，不再整容器换型导致舞台忽宽忽窄 */
        <div className="battle-stage replay-stage">
          <div className="stage-mid">
            {session && snapshot ? (
              <BattleStagePane
                snapshot={snapshot}
                session={session}
                dex={dex}
                animation={settings.animation}
                animationSpeed={settings.animationSpeed}
                logLines={record.log}
                highlightTurn={curTurn}
                onPlayingChange={setStagePlaying}
              />
            ) : (
              <div className="empty-hint replay-booting">复现会话启动中…</div>
            )}
          </div>
        </div>
      ) : (
        <div className="battle-log standalone replay-log-reveal">
          <TurnLogReveal lines={record.log} uptoTurn={curTurn} />
        </div>
      )}
    </div>
  );
}

/** 日志揭示模式：只显示到当前回合的分组（含之前的全部回合），当前回合高亮 */
function TurnLogReveal(props: { lines: string[]; uptoTurn: number }): JSX.Element {
  const { lines, uptoTurn } = props;
  const shown = useMemo(() => {
    const groups = turnGroups(lines);
    const out: string[] = [];
    for (const g of groups) {
      if (g.turn != null && g.turn > uptoTurn) break;
      out.push(...g.lines);
      if (g.turn != null) out.push(`|turn|${g.turn}`);
    }
    return out;
  }, [lines, uptoTurn]);
  return <TurnLogView lines={shown} highlightTurn={uptoTurn} />;
}
