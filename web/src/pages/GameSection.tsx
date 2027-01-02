/* 游戏功能分区：由统一壳侧栏 / 移动端功能条承担切换，内容区专注当前功能页。 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { navigate } from "../lib/router";
import { useIsMobile } from "../lib/useIsMobile";
import { usePkt, type GameFeature } from "../state/game";
import { loadGames, FEATURES, type GameRow } from "../components/games";
import { MonoIcon } from "../components/badges";
import { DexPage } from "./DexPage";
import { EvPage } from "./EvPage";
import { SandwichesPage } from "./SandwichesPage";
import { DonutsPage } from "./DonutsPage";
import { CurryPage } from "./CurryPage";

/* 移动端功能条短标签 */
const FEATURE_SHORT: Record<string, string> = {
  dex: "图鉴",
  ev: "努力值",
  sandwich: "三明治",
  donut: "甜甜圈",
  curry: "咖喱",
};

export function GameSection({ gameId, feature }: { gameId: string; feature: string }): JSX.Element {
  const setGame = usePkt((s) => s.setGame);
  const isMobile = useIsMobile();
  const [game, setGameRow] = useState<GameRow | null>(null);
  const [gamesLoaded, setGamesLoaded] = useState(false);

  useEffect(() => {
    setGame(gameId as never, feature as GameFeature);
    loadGames().then((gs) => {
      setGameRow(gs.find((g) => g.id === gameId) || null);
      setGamesLoaded(true);
    });
  }, [gameId, feature, setGame]);

  /* games.features 已含特化功能键（curry/sandwich/donut 随游戏入表），勿再硬编码追加 */
  const features = useMemo(
    () =>
      (game?.features ?? ["dex", "ev"])
        .map((k) => FEATURES[k])
        .filter((f): f is (typeof FEATURES)[string] => Boolean(f)),
    [game],
  );

  const goFeature = (key: string) => {
    navigate(`#/game/${gameId}/${key}`);
  };

  let body: ReactNode;
  switch (feature) {
    case "dex":
      body = <DexPage key={gameId} gameId={gameId} />;
      break;
    case "ev":
      body = <EvPage key={gameId} gameId={gameId} />;
      break;
    case "sandwich":
      body = <SandwichesPage />;
      break;
    case "donut":
      body = <DonutsPage />;
      break;
    case "curry":
      body = <CurryPage />;
      break;
    default:
      body = <DexPage key={gameId} gameId={gameId} />;
  }

  return (
    <div className="game-shell">
      <div className="game-main">
        {isMobile && gamesLoaded && game && features.length > 1 && (
          <nav className="game-subnav-mobile" aria-label="游戏功能切换">
            {features.map((f) => (
              <button
                key={f.key}
                type="button"
                className={"game-subnav-pill" + (feature === f.key ? " active" : "")}
                onClick={() => goFeature(f.key)}
              >
                <MonoIcon name={f.icon} size={15} />
                <span>{FEATURE_SHORT[f.key] ?? f.label}</span>
              </button>
            ))}
          </nav>
        )}
        {!gamesLoaded && (
          <div className="empty-hint" style={{ padding: 30 }}>
            加载中…
          </div>
        )}
        {gamesLoaded && !game && (
          <div className="empty-hint" style={{ padding: 30 }}>
            未知游戏：{gameId}
          </div>
        )}
        {gamesLoaded && game && body}
      </div>
    </div>
  );
}
