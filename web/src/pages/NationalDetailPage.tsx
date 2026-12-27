/* 全国图鉴·单只宝可梦详情页（national 语境专用布局：中轴英雄卡 + 双栏均衡 + 全宽图鉴介绍）
 * 复用 detail/ 子组件（FormStrip / DetailHeroCard / StatCalculatorCard / TypeEffectivenessCard），
 * 保持 nd- 布局样式与地区详情页完全隔离。 */
import { useEffect, useMemo, useState } from "react";
import {
  fetchMetaNatures,
  fetchPokemonDetail,
  updateCaughtState,
  type NatureRow,
  type PokemonDetailResponse,
  type PokemonFormRow,
} from "../data/api";
import { caughtMap, NATIONAL_DEX } from "../state/user";
import { FlavorList, AbilityList, EvoChain } from "../components/pokedex";
import { toast } from "../components/toast";
import { LoadingState, EmptyState } from "../components/PageChrome";
import { FormStrip } from "./detail/FormStrip";
import { DetailHeroCard } from "./detail/DetailHeroCard";
import { StatCalculatorCard } from "./detail/StatCalculatorCard";
import { TypeEffectivenessCard } from "./detail/TypeEffectivenessCard";

const FLAVOR_PREVIEW = 8;

export function NationalDetailPage({
  speciesId,
  query,
}: {
  speciesId: number;
  query: URLSearchParams;
}): JSX.Element {
  const [loading, setLoading] = useState(true);
  const [d, setD] = useState<PokemonDetailResponse | null>(null);
  const [formId, setFormId] = useState<number | null>(null);
  const [natures, setNatures] = useState<NatureRow[]>([]);
  const [flavorOpen, setFlavorOpen] = useState(false);
  const [caught, setCaught] = useState<boolean>(() =>
    Boolean(caughtMap(NATIONAL_DEX).get(speciesId)),
  );

  const formQuery = query.get("form") || "";

  useEffect(() => {
    setCaught(Boolean(caughtMap(NATIONAL_DEX).get(speciesId)));
    setFlavorOpen(false);
  }, [speciesId]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const data = await fetchPokemonDetail(speciesId, {
          form: formQuery || undefined,
        });
        if (!alive) return;
        const wantSuffix = data.selected_suffix || "";
        const want = wantSuffix
          ? data.forms.find((f) => (f.identifier || "").endsWith("-" + wantSuffix))
          : null;
        setD(data);
        setFormId((want || data.default_form || data.forms[0])?.id ?? null);
      } catch {
        if (alive) setD(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    const scroller = document.querySelector(".app-main") || document.querySelector(".game-main");
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
    return () => {
      alive = false;
    };
  }, [speciesId, formQuery]);

  useEffect(() => {
    let alive = true;
    if (!natures.length) {
      fetchMetaNatures()
        .then((ns) => alive && setNatures(ns))
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [natures.length]);

  const onFormChange = (fid: number) => {
    if (fid === formId || !d) return;
    setFormId(fid);
    const f = (d.forms || []).find((x) => x.id === fid);
    const ident = (f && f.identifier) || "";
    const suffix = f && f.is_default ? "" : ident.split("-").slice(1).join("-");
    if (suffix !== (d.selected_suffix || "")) {
      void (async () => {
        const data = await fetchPokemonDetail(speciesId, { form: suffix || "base" });
        setD(data);
      })();
    }
  };

  async function toggleCaught(): Promise<void> {
    const next = !caught;
    setCaught(next);
    try {
      await updateCaughtState({
        profile_id: 1,
        dex_id: NATIONAL_DEX,
        species_id: speciesId,
        caught: next,
      });
    } catch (err) {
      setCaught(!next);
      toast("标记失败：" + (err as Error).message, "error");
    }
  }

  const curForm: PokemonFormRow = useMemo(() => {
    const fallback: PokemonFormRow = { types: "", ability_list: [], height: 0, weight: 0, id: 0 };
    if (!d) return fallback;
    return d.forms.find((f) => f.id === formId) || d.default_form || fallback;
  }, [d, formId]);

  const curFlavor = useMemo(() => {
    if (!d) return [];
    const ff = d.form_flavor || {};
    return ff[String(curForm.id)] || d.flavor || [];
  }, [d, curForm]);

  const curEv = useMemo(() => {
    const pick = (k: "hp" | "atk" | "def" | "spa" | "spd" | "spe"): number => {
      const fv = curForm[("ev_" + k) as keyof PokemonFormRow];
      return typeof fv === "number" ? fv : (d?.ev || {})[k] || 0;
    };
    return {
      hp: pick("hp"),
      atk: pick("atk"),
      def: pick("def"),
      spa: pick("spa"),
      spd: pick("spd"),
      spe: pick("spe"),
    };
  }, [curForm, d]);

  const baseStats = useMemo((): Record<string, number> => {
    if (!curForm || curForm.hp == null) return {};
    return {
      hp: curForm.hp,
      atk: curForm.atk ?? 0,
      def: curForm.def ?? 0,
      spa: curForm.spa ?? 0,
      spd: curForm.spd ?? 0,
      spe: curForm.spe ?? 0,
    };
  }, [curForm]);

  if (loading && !d) return <LoadingState />;
  if (!d)
    return (
      <EmptyState
        text="未找到该宝可梦"
        actionLabel="返回全国图鉴"
        onAction={() => (location.hash = "#/national")}
      />
    );

  const flavorList = curFlavor || [];
  const flavorShown = flavorOpen ? flavorList : flavorList.slice(0, FLAVOR_PREVIEW);

  return (
    <div className={"pkt-page nd-page" + (loading ? " loading" : "")}>
      <div className="page-head">
        <button
          type="button"
          className="pkt-btn pkt-btn-sm"
          onClick={() => (location.hash = "#/national")}
        >
          ← 返回全国图鉴
        </button>
        <button
          type="button"
          className="pkt-btn pkt-btn-sm"
          disabled={speciesId <= 1}
          onClick={() => {
            if (speciesId > 1) location.hash = `#/pokemon/${speciesId - 1}?national=1`;
          }}
        >
          ← 上一只
        </button>
        <button
          type="button"
          className="pkt-btn pkt-btn-sm"
          disabled={speciesId >= 1025}
          onClick={() => {
            if (speciesId < 1025) location.hash = `#/pokemon/${speciesId + 1}?national=1`;
          }}
        >
          下一只 →
        </button>
        <span className="pkt-chip">全国图鉴</span>
      </div>

      <FormStrip forms={d.forms} activeId={formId} onSelect={onFormChange} />

      <DetailHeroCard
        variant="national"
        id="nd-basic"
        species={d.species}
        curForm={curForm}
        curEv={curEv}
        caught={caught}
        onToggleCaught={() => void toggleCaught()}
      />

      {/* 双栏主体：左=种族值/能力值 + 相性，右=进化链 + 特性 */}
      <div className="nd-cols">
        <div className="nd-col">
          <StatCalculatorCard id="nd-stats" baseStats={baseStats} natures={natures} />
          <TypeEffectivenessCard id="nd-eff" types={curForm.types} />
        </div>

        <div className="nd-col">
          <div className="block" id="nd-evo">
            <h3>进化链</h3>
            <EvoChain evo={d.evolution} current={speciesId} gameId="" extraQuery="national=1" />
          </div>

          <div className="block">
            <h3>特性</h3>
            <AbilityList abilities={curForm.ability_list || []} />
          </div>
        </div>
      </div>

      {/* 图鉴介绍：全世代收录（全宽，默认收起长列表） */}
      <div className="block nd-flavor" id="nd-flavor">
        <div className="page-head" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>图鉴介绍</h3>
          <span className="muted" style={{ fontSize: 12 }}>
            全世代版本收录
          </span>
        </div>
        <FlavorList flavor={flavorShown} />
        {flavorList.length > FLAVOR_PREVIEW && (
          <button
            type="button"
            className="pkt-btn pkt-btn-sm primary-plain nd-flavor-toggle"
            onClick={() => setFlavorOpen((v) => !v)}
          >
            {flavorOpen ? "收起" : `展开全部（${flavorList.length} 条）`}
          </button>
        )}
      </div>
    </div>
  );
}
