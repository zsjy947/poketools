"""构建期中文补丁审计与同步候选导出工具（poketools.db ↔ web/src/data/zh-*.ts）。

用途：
  1. 以 `data/poketools.db`（species/forms/items/abilities/moves）为事实基线，
     审计 `web/src/data/zh-gen.ts`、`web/src/data/zh-patch.ts`、`web/src/data/battle-items.ts`
     的覆盖率、缺失项与译名分歧；
  2. 支持输出结构化 JSON 审计报告（`--report-json`）及面向补丁维护的缺失/分歧候选清单
     （`--export-missing`），让前端中文补丁由数据管线驱动而非盲目手工对照。

用法：
  python scripts/sync_zh_patches.py --check
  python scripts/sync_zh_patches.py --report-json
  python scripts/sync_zh_patches.py --export-missing missing_zh.json
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = ROOT / "data" / "poketools.db"
DEFAULT_ZH_GEN = ROOT / "web" / "src" / "data" / "zh-gen.ts"
DEFAULT_ZH_PATCH = ROOT / "web" / "src" / "data" / "zh-patch.ts"
DEFAULT_BATTLE_ITEMS = ROOT / "web" / "src" / "data" / "battle-items.ts"

_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")
_ZH_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")
_RECORD_ENTRY_RE = re.compile(r'^\s*(?:"([^"]+)"|([A-Za-z0-9_]+))\s*:\s*"((?:[^"\\]|\\.)*)"', re.M)
_SET_STRING_RE = re.compile(r'"((?:[^"\\]|\\.)*)"')
_ITEM_VARIANT_SUFFIX_RE = re.compile(r"--(?:held|bag)$")
_DYNAMIC_FORM_SUFFIX_RE = re.compile(r"(?:megax|megay|mega|gmax)$")


def to_id(text: str) -> str:
    """与 Pokémon Showdown `toID()` 一致的标识符归一：仅保留小写 ASCII 字母与数字。"""
    return _NON_ALNUM_RE.sub("", text.lower())


def has_zh(text: str | None) -> bool:
    """判断字符串是否包含简体/汉字字符。"""
    return bool(text and _ZH_CHAR_RE.search(text))


def _unescape_ts_string(raw: str) -> str:
    return raw.replace(r"\"", '"').replace(r"\\", "\\")


def parse_ts_record(path: Path, const_name: str) -> dict[str, str]:
    """解析 TS 源文件里的 `export const <NAME>: Record<...> = { ... };` 字符串映射表。"""
    text = path.read_text(encoding="utf-8")
    match = re.search(rf"export const {re.escape(const_name)}\b[^=]*=\s*\{{(.*?)\n\}};", text, re.S)
    if not match:
        raise ValueError(f"{path} 中未找到导出常量 {const_name}")
    body = match.group(1)
    out: dict[str, str] = {}
    for entry in _RECORD_ENTRY_RE.finditer(body):
        key = entry.group(1) or entry.group(2)
        if key:
            out[key] = _unescape_ts_string(entry.group(3))
    return out


def parse_ts_set(path: Path, const_name: str) -> list[str]:
    """解析 TS 源文件里的 `export const <NAME>: ReadonlySet<string> = new Set([...]);`。"""
    text = path.read_text(encoding="utf-8")
    match = re.search(rf"export const {re.escape(const_name)}\b[^=]*=\s*new Set\(\[(.*?)\]\);", text, re.S)
    if not match:
        raise ValueError(f"{path} 中未找到导出集合 {const_name}")
    return [_unescape_ts_string(m.group(1)) for m in _SET_STRING_RE.finditer(match.group(1))]


@dataclass(frozen=True)
class FormEntry:
    identifier: str
    species_id_str: str
    species_zh: str
    form_label: str
    expected_zh: str
    is_default: bool
    is_mega: bool


@dataclass(frozen=True)
class DbCatalog:
    species: dict[str, str]
    forms: dict[str, FormEntry]
    items: dict[str, str]
    item_aliases: dict[str, str]
    moves: dict[str, str]
    abilities_total: int
    abilities_with_zh: int
    abilities_with_effect: int
    missing_zh_species: list[str]
    missing_zh_items: list[str]
    missing_zh_moves: list[str]
    missing_zh_abilities: list[int]


def _compose_form_zh(species_zh: str, form_label: str) -> str:
    label = (form_label or "").strip()
    if not label:
        return species_zh
    if species_zh and species_zh in label:
        return label
    return f"{species_zh}{label}"


def load_db_catalog(db_path: Path) -> DbCatalog:
    """从 poketools.db 读取 species/forms/items/abilities/moves 的中文目录快照。"""
    if not db_path.is_file():
        raise FileNotFoundError(f"数据库不存在：{db_path}")

    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        species: dict[str, str] = {}
        missing_zh_species: list[str] = []
        for ident, name_zh in con.execute("SELECT identifier, name_zh FROM species"):
            if not ident:
                continue
            sid = to_id(ident)
            val = (name_zh or "").strip()
            species[sid] = val
            if not has_zh(val):
                missing_zh_species.append(ident)

        forms: dict[str, FormEntry] = {}
        for ident, sp_ident, sp_zh, form_label, is_default, is_mega in con.execute(
            """
            SELECT f.identifier, s.identifier, s.name_zh, f.form_label, f.is_default, f.is_mega
            FROM forms f
            JOIN species s ON s.id = f.species_id
            """
        ):
            if not ident:
                continue
            fid = to_id(ident)
            sp_zh_s = (sp_zh or "").strip()
            lbl_s = (form_label or "").strip()
            forms[fid] = FormEntry(
                identifier=ident,
                species_id_str=to_id(sp_ident or ""),
                species_zh=sp_zh_s,
                form_label=lbl_s,
                expected_zh=_compose_form_zh(sp_zh_s, lbl_s),
                is_default=bool(is_default),
                is_mega=bool(is_mega),
            )

        items: dict[str, str] = {}
        item_aliases: dict[str, str] = {}
        missing_zh_items: list[str] = []
        for ident, name_zh in con.execute("SELECT identifier, name_zh FROM items"):
            if not ident:
                continue
            iid = to_id(ident)
            val = (name_zh or "").strip()
            if iid not in items or (not has_zh(items[iid]) and has_zh(val)):
                items[iid] = val
            if not has_zh(val):
                missing_zh_items.append(ident)
            stripped = _ITEM_VARIANT_SUFFIX_RE.sub("", ident)
            if stripped != ident:
                alias_id = to_id(stripped)
                if alias_id not in item_aliases:
                    item_aliases[alias_id] = val

        moves: dict[str, str] = {}
        missing_zh_moves: list[str] = []
        for ident, name_zh in con.execute("SELECT identifier, name_zh FROM moves"):
            if not ident:
                continue
            mid = to_id(ident)
            val = (name_zh or "").strip()
            moves[mid] = val
            if not has_zh(val):
                missing_zh_moves.append(ident)

        abilities_total = 0
        abilities_with_zh = 0
        abilities_with_effect = 0
        missing_zh_abilities: list[int] = []
        for ab_id, name_zh, effect in con.execute("SELECT ability_id, name_zh, effect FROM abilities"):
            abilities_total += 1
            if has_zh(name_zh):
                abilities_with_zh += 1
            else:
                missing_zh_abilities.append(int(ab_id))
            if (effect or "").strip():
                abilities_with_effect += 1
    finally:
        con.close()

    return DbCatalog(
        species=species,
        forms=forms,
        items=items,
        item_aliases=item_aliases,
        moves=moves,
        abilities_total=abilities_total,
        abilities_with_zh=abilities_with_zh,
        abilities_with_effect=abilities_with_effect,
        missing_zh_species=sorted(missing_zh_species),
        missing_zh_items=sorted(missing_zh_items),
        missing_zh_moves=sorted(missing_zh_moves),
        missing_zh_abilities=sorted(missing_zh_abilities),
    )


def _lookup_item_zh(catalog: DbCatalog, item_id: str) -> tuple[str | None, bool]:
    """查找道具中文名；返回 `(name_zh, via_alias)`。"""
    if item_id in catalog.items:
        return catalog.items[item_id], False
    if item_id in catalog.item_aliases:
        return catalog.item_aliases[item_id], True
    return None, False


def _match_base_species(form_id: str, species_map: dict[str, str]) -> tuple[str, str] | None:
    """对 DB forms 中不存在的 Showdown 衍生形态 ID，按最长物种前缀匹配其基础物种。"""
    best: tuple[str, str] | None = None
    for sid, zh in species_map.items():
        if form_id.startswith(sid) and (best is None or len(sid) > len(best[0])):
            best = (sid, zh)
    return best


def audit_translations(
    db_path: Path = DEFAULT_DB,
    zh_gen_path: Path = DEFAULT_ZH_GEN,
    zh_patch_path: Path = DEFAULT_ZH_PATCH,
    battle_items_path: Path = DEFAULT_BATTLE_ITEMS,
) -> dict[str, Any]:
    """执行完整审计，返回结构化报告字典。"""
    catalog = load_db_catalog(db_path)
    zh_species_gen = parse_ts_record(zh_gen_path, "ZH_SPECIES_GEN")
    zh_items_gen = parse_ts_record(zh_gen_path, "ZH_ITEMS_GEN")
    zh_patch = parse_ts_record(zh_patch_path, "ZH_PATCH")
    zh_item_desc = parse_ts_record(zh_patch_path, "ZH_ITEM_DESC")
    battle_items = parse_ts_set(battle_items_path, "BATTLE_ITEM_IDS")

    # 1. ZH_ITEMS_GEN vs poketools.db.items
    zh_items_matched = 0
    zh_items_missing_in_db: list[str] = []
    zh_items_divergent: list[dict[str, str]] = []
    zh_items_non_zh: list[dict[str, str]] = []
    for item_id, ts_zh in zh_items_gen.items():
        if not has_zh(ts_zh):
            zh_items_non_zh.append({"id": item_id, "ts_zh": ts_zh})
        db_zh, _ = _lookup_item_zh(catalog, item_id)
        if db_zh is None:
            zh_items_missing_in_db.append(item_id)
        elif db_zh != ts_zh:
            zh_items_divergent.append({"id": item_id, "ts_zh": ts_zh, "db_zh": db_zh})
        else:
            zh_items_matched += 1

    # 2. ZH_SPECIES_GEN vs poketools.db.{forms, species}
    zh_species_matched = 0
    zh_species_missing_in_db: list[dict[str, str]] = []
    zh_species_divergent: list[dict[str, str]] = []
    zh_species_non_zh: list[dict[str, str]] = []
    for sp_id, ts_zh in zh_species_gen.items():
        if not has_zh(ts_zh):
            zh_species_non_zh.append({"id": sp_id, "ts_zh": ts_zh})
        if sp_id in catalog.forms:
            form = catalog.forms[sp_id]
            if form.expected_zh == ts_zh:
                zh_species_matched += 1
            else:
                zh_species_divergent.append(
                    {
                        "id": sp_id,
                        "ts_zh": ts_zh,
                        "db_zh": form.expected_zh,
                        "reason": "form_label_diff",
                    }
                )
        elif sp_id in catalog.species:
            db_zh = catalog.species[sp_id]
            if db_zh == ts_zh:
                zh_species_matched += 1
            else:
                zh_species_divergent.append(
                    {
                        "id": sp_id,
                        "ts_zh": ts_zh,
                        "db_zh": db_zh,
                        "reason": "species_name_diff",
                    }
                )
        else:
            base = _match_base_species(sp_id, catalog.species)
            base_id = base[0] if base else ""
            base_zh = base[1] if base else ""
            zh_species_missing_in_db.append({"id": sp_id, "ts_zh": ts_zh, "base_species_id": base_id})
            if base_zh and base_zh not in ts_zh:
                zh_species_divergent.append(
                    {
                        "id": sp_id,
                        "ts_zh": ts_zh,
                        "db_zh": base_zh,
                        "reason": "base_species_prefix_mismatch",
                    }
                )

    # 3. ZH_PATCH vs poketools.db
    zh_patch_non_zh = [{"id": k, "ts_zh": v} for k, v in zh_patch.items() if not has_zh(v)]
    zh_patch_db_conflicts: list[dict[str, str]] = []
    for pid, ts_zh in zh_patch.items():
        db_zh, _ = _lookup_item_zh(catalog, pid)
        if db_zh is not None and has_zh(db_zh) and db_zh != ts_zh:
            zh_patch_db_conflicts.append({"id": pid, "ts_zh": ts_zh, "db_zh": db_zh})

    # 4. BATTLE_ITEM_IDS vs poketools.db.items + ZH_ITEMS_GEN / ZH_PATCH
    bi_in_db = 0
    bi_via_alias = 0
    bi_missing_in_db: list[dict[str, Any]] = []
    bi_db_missing_zh: list[str] = []
    bi_covered_by_zh_gen = 0
    bi_covered_by_zh_patch = 0
    for item_id in battle_items:
        in_gen = item_id in zh_items_gen
        in_patch = item_id in zh_patch
        if in_gen:
            bi_covered_by_zh_gen += 1
        if in_patch:
            bi_covered_by_zh_patch += 1
        db_zh, via_alias = _lookup_item_zh(catalog, item_id)
        if db_zh is None:
            bi_missing_in_db.append(
                {
                    "id": item_id,
                    "in_zh_gen": in_gen,
                    "in_zh_patch": in_patch,
                }
            )
        else:
            bi_in_db += 1
            if via_alias:
                bi_via_alias += 1
            if not has_zh(db_zh):
                bi_db_missing_zh.append(item_id)

    # 5. DB 非默认静态形态候选（排除动态 mega/gmax，由 zh-patch.ts 运行时派生）
    db_forms_without_zh_gen: dict[str, str] = {}
    for fid, form in sorted(catalog.forms.items()):
        if form.is_default or form.is_mega or _DYNAMIC_FORM_SUFFIX_RE.search(fid):
            continue
        if fid not in zh_species_gen and form.form_label and has_zh(form.expected_zh):
            db_forms_without_zh_gen[fid] = form.expected_zh

    return {
        "summary": {
            "db": {
                "species": len(catalog.species),
                "forms": len(catalog.forms),
                "items": len(catalog.items),
                "moves": len(catalog.moves),
                "abilities": catalog.abilities_total,
                "abilities_with_zh": catalog.abilities_with_zh,
                "abilities_with_effect": catalog.abilities_with_effect,
            },
            "ts": {
                "zh_species_gen": len(zh_species_gen),
                "zh_items_gen": len(zh_items_gen),
                "zh_patch": len(zh_patch),
                "zh_item_desc": len(zh_item_desc),
                "battle_items": len(battle_items),
            },
            "issues": {
                "zh_items_divergent": len(zh_items_divergent),
                "zh_items_missing_in_db": len(zh_items_missing_in_db),
                "zh_items_non_zh": len(zh_items_non_zh),
                "zh_species_divergent": len(zh_species_divergent),
                "zh_species_missing_in_db": len(zh_species_missing_in_db),
                "zh_species_non_zh": len(zh_species_non_zh),
                "zh_patch_db_conflicts": len(zh_patch_db_conflicts),
                "zh_patch_non_zh": len(zh_patch_non_zh),
                "battle_items_missing_in_db": len(bi_missing_in_db),
                "battle_items_db_missing_zh": len(bi_db_missing_zh),
                "db_forms_without_zh_gen": len(db_forms_without_zh_gen),
            },
        },
        "zh_items_gen": {
            "total": len(zh_items_gen),
            "matched": zh_items_matched,
            "missing_in_db": zh_items_missing_in_db,
            "divergent": zh_items_divergent,
            "non_zh": zh_items_non_zh,
        },
        "zh_species_gen": {
            "total": len(zh_species_gen),
            "matched_exact": zh_species_matched,
            "missing_in_db": zh_species_missing_in_db,
            "divergent": zh_species_divergent,
            "non_zh": zh_species_non_zh,
        },
        "zh_patch": {
            "total": len(zh_patch),
            "non_zh": zh_patch_non_zh,
            "db_conflicts": zh_patch_db_conflicts,
        },
        "battle_items": {
            "total": len(battle_items),
            "in_db": bi_in_db,
            "via_alias": bi_via_alias,
            "covered_by_zh_gen": bi_covered_by_zh_gen,
            "covered_by_zh_patch": bi_covered_by_zh_patch,
            "missing_in_db": bi_missing_in_db,
            "db_missing_zh": bi_db_missing_zh,
        },
        "db_coverage": {
            "missing_zh_species": catalog.missing_zh_species,
            "missing_zh_items": catalog.missing_zh_items,
            "missing_zh_moves": catalog.missing_zh_moves,
            "missing_zh_abilities": catalog.missing_zh_abilities,
        },
        "db_forms_without_zh_gen": db_forms_without_zh_gen,
    }


def build_missing_export(report: dict[str, Any]) -> dict[str, Any]:
    """从审计报告提取可直接用于维护补丁的缺失/分歧清单。"""
    return {
        "zh_items_divergent": {
            d["id"]: {"ts_zh": d["ts_zh"], "db_zh": d["db_zh"]}
            for d in report["zh_items_gen"]["divergent"]
        },
        "zh_items_missing_in_db": report["zh_items_gen"]["missing_in_db"],
        "zh_species_divergent": {
            d["id"]: {"ts_zh": d["ts_zh"], "db_zh": d["db_zh"], "reason": d["reason"]}
            for d in report["zh_species_gen"]["divergent"]
        },
        "zh_species_missing_in_db": report["zh_species_gen"]["missing_in_db"],
        "zh_patch_db_conflicts": report["zh_patch"]["db_conflicts"],
        "battle_items_missing_in_db": report["battle_items"]["missing_in_db"],
        "battle_items_db_missing_zh": report["battle_items"]["db_missing_zh"],
        "db_forms_without_zh_gen": report["db_forms_without_zh_gen"],
        "db_missing_zh": report["db_coverage"],
    }


def format_check_report(report: dict[str, Any], *, max_samples: int = 20) -> str:
    """格式化面向终端的可读审计摘要。"""
    s_db = report["summary"]["db"]
    s_ts = report["summary"]["ts"]
    zi = report["zh_items_gen"]
    zs = report["zh_species_gen"]
    zp = report["zh_patch"]
    bi = report["battle_items"]
    forms_extra = report["db_forms_without_zh_gen"]

    lines = [
        "=== 中文补丁覆盖与一致性审计 (poketools.db ↔ web/src/data) ===",
        (
            f"DB 基准：species={s_db['species']}, forms={s_db['forms']}, "
            f"items={s_db['items']}, moves={s_db['moves']}, "
            f"abilities={s_db['abilities']} (zh={s_db['abilities_with_zh']}, effect={s_db['abilities_with_effect']})"
        ),
        (
            f"TS 补丁：ZH_SPECIES_GEN={s_ts['zh_species_gen']}, ZH_ITEMS_GEN={s_ts['zh_items_gen']}, "
            f"ZH_PATCH={s_ts['zh_patch']}, ZH_ITEM_DESC={s_ts['zh_item_desc']}, "
            f"BATTLE_ITEM_IDS={s_ts['battle_items']}"
        ),
        "",
        (
            f"[ZH_ITEMS_GEN] {zi['matched']}/{zi['total']} 与 DB 完全一致 | "
            f"分歧={len(zi['divergent'])} | DB未收录={len(zi['missing_in_db'])} | 非中文={len(zi['non_zh'])}"
        ),
    ]
    for d in zi["divergent"][:max_samples]:
        lines.append(f"  - 分歧 {d['id']}: ts='{d['ts_zh']}' vs db='{d['db_zh']}'")

    lines.append(
        f"[ZH_SPECIES_GEN] {zs['matched_exact']}/{zs['total']} 与 DB 形态/物种精确一致 | "
        f"分歧={len(zs['divergent'])} | 仅Showdown侧ID={len(zs['missing_in_db'])} | 非中文={len(zs['non_zh'])}"
    )
    for d in zs["divergent"][:max_samples]:
        lines.append(f"  - 分歧 {d['id']} ({d['reason']}): ts='{d['ts_zh']}' vs db='{d['db_zh']}'")

    lines.append(
        f"[ZH_PATCH] 共 {zp['total']} 项 | 与DB分歧={len(zp['db_conflicts'])} | 非中文={len(zp['non_zh'])}"
    )
    for d in zp["db_conflicts"][:max_samples]:
        lines.append(f"  - 冲突 {d['id']}: ts='{d['ts_zh']}' vs db='{d['db_zh']}'")

    lines.append(
        f"[BATTLE_ITEM_IDS] {bi['in_db']}/{bi['total']} 命中 DB（含别名 {bi['via_alias']}）| "
        f"DB未收录={len(bi['missing_in_db'])} | DB缺中文={len(bi['db_missing_zh'])} | "
        f"zh-gen覆盖={bi['covered_by_zh_gen']} | zh-patch覆盖={bi['covered_by_zh_patch']}"
    )
    if bi["missing_in_db"]:
        sample_ids = ", ".join(x["id"] for x in bi["missing_in_db"][:max_samples])
        suffix = " ..." if len(bi["missing_in_db"]) > max_samples else ""
        lines.append(f"  - DB未收录样本：{sample_ids}{suffix}")

    lines.append(
        f"[DB 非默认静态形态候选] 未在 ZH_SPECIES_GEN 显式登记的 DB 形态：{len(forms_extra)} 项"
        "（多数由引擎 zh-cn 直接覆盖，导出详情用 --export-missing）"
    )
    return "\n".join(lines)


def _write_json_output(payload: dict[str, Any], target: str) -> None:
    rendered = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    if target == "-":
        sys.stdout.write(rendered)
    else:
        out_path = Path(target)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(rendered, encoding="utf-8")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="审计 web/src/data 中文补丁与 poketools.db 的覆盖率及一致性"
    )
    parser.add_argument("--db", type=Path, default=DEFAULT_DB, help="poketools.db 路径")
    parser.add_argument("--zh-gen", type=Path, default=DEFAULT_ZH_GEN, help="zh-gen.ts 路径")
    parser.add_argument("--zh-patch", type=Path, default=DEFAULT_ZH_PATCH, help="zh-patch.ts 路径")
    parser.add_argument(
        "--battle-items", type=Path, default=DEFAULT_BATTLE_ITEMS, help="battle-items.ts 路径"
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="打印人类可读审计报告（默认退出码 0，仅报告）",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="与 --check 联用：若存在非中文值或道具/补丁译名分歧则返回退出码 1",
    )
    parser.add_argument(
        "--report-json",
        nargs="?",
        const="-",
        default=None,
        metavar="PATH",
        help="输出完整 JSON 审计报告（省略路径或 '-' 输出到 stdout）",
    )
    parser.add_argument(
        "--export-missing",
        nargs="?",
        const="-",
        default=None,
        metavar="PATH",
        help="导出缺失/分歧与 DB 候选 JSON 清单（省略路径或 '-' 输出到 stdout）",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    report = audit_translations(
        db_path=args.db,
        zh_gen_path=args.zh_gen,
        zh_patch_path=args.zh_patch,
        battle_items_path=args.battle_items,
    )

    no_output_flag = not args.check and args.report_json is None and args.export_missing is None
    if args.check or no_output_flag:
        print(format_check_report(report))

    if args.report_json is not None:
        _write_json_output(report, args.report_json)

    if args.export_missing is not None:
        _write_json_output(build_missing_export(report), args.export_missing)

    if args.strict:
        issues = report["summary"]["issues"]
        hard_errors = (
            issues["zh_items_divergent"]
            + issues["zh_items_non_zh"]
            + issues["zh_species_non_zh"]
            + issues["zh_patch_non_zh"]
            + issues["zh_patch_db_conflicts"]
            + issues["battle_items_db_missing_zh"]
        )
        if hard_errors > 0:
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
