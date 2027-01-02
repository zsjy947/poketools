/* 详情页跨版本语境切换条：仅列该宝可梦实际收录的 Switch 作品（+ 直接链接当前游戏）与全国图鉴 */
import { useMemo } from "react";
import type { PokemonDexRef } from "../../data/api";
import { navigate } from "../../lib/router";
import { GAME_THEME_META } from "../../state/workspace";

const CANONICAL_GAME_ORDER: ReadonlyArray<string> = [
  "sword-shield",
  "brilliant-diamond-shining-pearl",
  "legends-arceus",
  "scarlet-violet",
  "legends-za",
];

const SHORT_GAME_LABELS: Record<string, string> = {
  "sword-shield": "剑 / 盾",
  "brilliant-diamond-shining-pearl": "晶钻 / 明珠",
  "legends-arceus": "阿尔宙斯",
  "scarlet-violet": "朱 / 紫",
  "legends-za": "传说 Z-A",
};

interface GamePillItem {
  gameId: string;
  label: string;
  color: string;
  dexId: string;
}

export function GameContextBar({
  speciesId,
  dexList,
  activeGameId,
  activeDexId,
  curSuffix,
  isNational = false,
}: {
  speciesId: number;
  dexList: PokemonDexRef[];
  activeGameId?: string | undefined;
  activeDexId?: string | undefined;
  curSuffix?: string | undefined;
  isNational?: boolean | undefined;
}): JSX.Element {
  const gameItems = useMemo((): GamePillItem[] => {
    const byGame = new Map<string, PokemonDexRef[]>();
    for (const ref of dexList || []) {
      if (!ref.game_id) continue;
      let arr = byGame.get(ref.game_id);
      if (!arr) {
        arr = [];
        byGame.set(ref.game_id, arr);
      }
      arr.push(ref);
    }

    const orderedIds: string[] = [];
    for (const gid of CANONICAL_GAME_ORDER) {
      if (byGame.has(gid) || (!isNational && activeGameId === gid)) {
        orderedIds.push(gid);
      }
    }
    for (const gid of byGame.keys()) {
      if (!orderedIds.includes(gid)) orderedIds.push(gid);
    }
    if (!isNational && activeGameId && !orderedIds.includes(activeGameId)) {
      orderedIds.push(activeGameId);
    }

    return orderedIds.map((gid) => {
      const refs = byGame.get(gid) || [];
      const matched =
        gid === activeGameId && activeDexId ? refs.find((r) => r.dex_id === activeDexId) : null;
      const dexId = matched?.dex_id ?? refs[0]?.dex_id ?? "";
      const meta = GAME_THEME_META[gid];
      const fallbackName = refs[0]?.game_zh || gid;
      return {
        gameId: gid,
        label: SHORT_GAME_LABELS[gid] ?? meta?.name ?? fallbackName,
        color: meta?.primary ?? "#64748b",
        dexId,
      };
    });
  }, [dexList, activeGameId, activeDexId, isNational]);

  const goGame = (item: GamePillItem): void => {
    const parts = [`game=${encodeURIComponent(item.gameId)}`];
    if (item.dexId) parts.push(`dex=${encodeURIComponent(item.dexId)}`);
    if (curSuffix) parts.push(`form=${encodeURIComponent(curSuffix)}`);
    navigate(`#/pokemon/${speciesId}?${parts.join("&")}`);
  };

  const goNational = (): void => {
    const parts = ["national=1"];
    if (curSuffix) parts.push(`form=${encodeURIComponent(curSuffix)}`);
    navigate(`#/pokemon/${speciesId}?${parts.join("&")}`);
  };

  return (
    <div className="dhub-ctx-bar" role="navigation" aria-label="切换图鉴版本语境">
      <span className="dhub-ctx-label">版本语境</span>
      <div className="dhub-ctx-pills">
        {gameItems.map((item) => {
          const active = !isNational && activeGameId === item.gameId;
          return (
            <button
              key={item.gameId}
              type="button"
              className={`dhub-ctx-pill${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => goGame(item)}
            >
              <span
                className="dhub-ctx-dot"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`dhub-ctx-pill dhub-ctx-national${isNational ? " is-active" : ""}`}
          aria-current={isNational ? "page" : undefined}
          onClick={goNational}
        >
          <span className="dhub-ctx-dot dhub-ctx-dot-nat" aria-hidden="true" />
          <span>全国图鉴</span>
        </button>
      </div>
    </div>
  );
}
