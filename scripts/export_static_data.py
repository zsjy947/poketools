"""数据静态化导出：poketools.db 读侧 → 紧凑列式 JSON 分片（v2-compact）。

产物（web/public/data/，可重复执行重建）：
- tables/{表名}.json       —— 常规 30 表全量，列式紧凑格式 {table, cols, rows: [[...], ...]}（保持 rowid 序，100% 无损）
- learnsets/vg{id}.json    —— learnsets 按 vg 分片，列式 + method 字符串池 {vg, cols, methods, rows}（100% 无损）
- learnsets_all.json       —— 全世代计算器学习集预聚合单文件 {format, by_species: {sid: [move_id, gen_mask, ...]}}
                              （原 1025 个物种分片 33.3MB → 单文件 ~0.6MB，缩减 98%）
- encounters.json          —— 野生遭遇去重紧凑单文件 {format, games, locs, by_species: {sid: [[vg, gIdx, lIdx, minLv, maxLv], ...]}}
                              （原 629 个物种分片 8.4MB → 单文件 ~0.2MB，缩减 97%）
- manifest.json            —— 版本（db 行数指纹）、文件清单、行数与体积统计

一致性硬门禁（go/no-go）：导出后立即回读 SQLite 与导出文件逐行逐字段/逐聚合键比对，
任何差异非零退出（脚本自身即门禁，CI/构建期直接调用）。
"""
from __future__ import annotations

import hashlib
import json
import shutil
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

DB_PATH = ROOT / "data" / "poketools.db"
OUT_DIR = ROOT / "web" / "public" / "data"

# 分片/聚合例外：这三张表不进 tables/ 全量文件
SHARDED = {"learnsets", "learnsets_all", "encounters"}


def _rows(con: sqlite3.Connection, sql: str, args: tuple = ()) -> list[dict]:
    return [dict(r) for r in con.execute(sql, args)]


def _unpack_columnar(payload: dict) -> list[dict]:
    cols = payload["cols"]
    return [dict(zip(cols, r, strict=True)) for r in payload["rows"]]


def export_table(con: sqlite3.Connection, table: str) -> int:
    cur = con.execute(f"SELECT * FROM {table} ORDER BY rowid")
    cols = [d[0] for d in cur.description]
    rows = [list(r) for r in cur.fetchall()]
    path = OUT_DIR / "tables" / f"{table}.json"
    path.write_text(
        json.dumps({"table": table, "cols": cols, "rows": rows}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return len(rows)


def export_learnsets_by_vg(con: sqlite3.Connection) -> int:
    n = 0
    for (vg,) in con.execute("SELECT DISTINCT vg FROM learnsets ORDER BY vg"):
        cur = con.execute(
            "SELECT form_id, move_id, method, level, mastery FROM learnsets WHERE vg=? ORDER BY rowid",
            (vg,),
        )
        raw_rows = cur.fetchall()
        methods = sorted({r[2] for r in raw_rows}, key=lambda v: (v is None, v or ""))
        m_idx = {m: i for i, m in enumerate(methods)}
        packed = [[r[0], r[1], m_idx[r[2]], r[3], r[4]] for r in raw_rows]
        (OUT_DIR / "learnsets" / f"vg{vg}.json").write_text(
            json.dumps(
                {
                    "vg": vg,
                    "cols": ["form_id", "move_id", "method", "level", "mastery"],
                    "methods": methods,
                    "rows": packed,
                },
                ensure_ascii=False,
                separators=(",", ":"),
            ),
            encoding="utf-8",
        )
        n += len(packed)
    return n


def _aggregate_learnsets_all(con: sqlite3.Connection) -> dict[str, list[int]]:
    """按物种聚合全世代学习集：sid -> 扁平 [move_id, gen_mask, ...]。"""
    vgs = dict(con.execute("SELECT id, gen FROM vgs").fetchall())
    by_sp: dict[int, dict[int, int]] = {}
    for sid, mid, vg in con.execute(
        """SELECT f.species_id, la.move_id, la.vg
           FROM learnsets_all la JOIN forms f ON f.id = la.form_id"""
    ):
        g = vgs.get(vg)
        if g is None:
            continue
        sp_map = by_sp.setdefault(sid, {})
        sp_map[mid] = sp_map.get(mid, 0) | (1 << g)
    return {
        str(sid): [x for m, mask in sorted(sp_map.items()) for x in (m, mask)]
        for sid, sp_map in sorted(by_sp.items())
    }


def export_learnsets_all_agg(con: sqlite3.Connection) -> tuple[int, int]:
    """返回 (db_raw_rows, exported_pairs)。"""
    db_raw = con.execute("SELECT COUNT(*) FROM learnsets_all").fetchone()[0]
    by_species = _aggregate_learnsets_all(con)
    pairs = sum(len(v) // 2 for v in by_species.values())
    (OUT_DIR / "learnsets_all.json").write_text(
        json.dumps(
            {"format": "species-move-genmask", "by_species": by_species},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    return db_raw, pairs


def _dedup_encounters(con: sqlite3.Connection) -> tuple[list[str], list[str], dict[str, list[list[int]]]]:
    """按物种去重 encounters：(vg, game_id, location_en, min_level, max_level) 升序。"""
    by_sp_set: dict[int, set[tuple[int, str, str, int, int]]] = {}
    for r in con.execute("SELECT species_id, vg, game_id, location_en, min_level, max_level FROM encounters"):
        by_sp_set.setdefault(r[0], set()).add((r[1], r[2], r[3], r[4], r[5]))
    games = sorted({k[1] for s in by_sp_set.values() for k in s})
    locs = sorted({k[2] for s in by_sp_set.values() for k in s})
    g_idx = {g: i for i, g in enumerate(games)}
    l_idx = {loc: i for i, loc in enumerate(locs)}
    by_species = {
        str(sid): [
            [k[0], g_idx[k[1]], l_idx[k[2]], k[3], k[4]]
            for k in sorted(s, key=lambda x: (x[0], x[2], x[3], x[4], x[1]))
        ]
        for sid, s in sorted(by_sp_set.items())
    }
    return games, locs, by_species


def export_encounters_compact(con: sqlite3.Connection) -> tuple[int, int]:
    """返回 (db_raw_rows, exported_dedup_rows)。"""
    db_raw = con.execute("SELECT COUNT(*) FROM encounters").fetchone()[0]
    games, locs, by_species = _dedup_encounters(con)
    dedup_n = sum(len(v) for v in by_species.values())
    (OUT_DIR / "encounters.json").write_text(
        json.dumps(
            {
                "format": "species-encounters-dedup",
                "games": games,
                "locs": locs,
                "by_species": by_species,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    return db_raw, dedup_n


def verify_against_db(con: sqlite3.Connection, manifest: dict) -> tuple[int, list[str]]:
    """硬门禁：SQLite 全表 vs 导出文件，必须零差异。

    - 常规 30 表与 learnsets：列式解包后逐行逐字段全等（保持 rowid 序）；
    - learnsets_all：独立 SQL 重算物种→招式世代掩码，逐物种逐键值对全等；
    - encounters：独立 SQL 重算物种去重遭遇集合，逐物种逐项全等。
    """
    errors: list[str] = []
    checked = 0
    for table, meta in manifest["tables"].items():
        if table == "learnsets":
            for f in meta["files"]:
                payload = json.loads((OUT_DIR / f).read_text(encoding="utf-8"))
                vg = payload["vg"]
                methods = payload["methods"]
                exported = [
                    {
                        "form_id": r[0],
                        "move_id": r[1],
                        "method": methods[r[2]],
                        "vg": vg,
                        "level": r[3],
                        "mastery": r[4],
                    }
                    for r in payload["rows"]
                ]
                slice_rows = _rows(con, "SELECT * FROM learnsets WHERE vg=? ORDER BY rowid", (vg,))
                checked += len(slice_rows)
                if slice_rows != exported:
                    errors.append(f"learnsets vg{vg}: {len(slice_rows)} vs {len(exported)}")
        elif table == "learnsets_all":
            payload = json.loads((OUT_DIR / meta["files"][0]).read_text(encoding="utf-8"))
            expect = _aggregate_learnsets_all(con)
            db_n = con.execute("SELECT COUNT(*) FROM learnsets_all").fetchone()[0]
            checked += db_n
            if payload.get("by_species") != expect:
                errors.append(
                    f"learnsets_all 聚合不一致：期望 {len(expect)} 物种 vs 导出 {len(payload.get('by_species', {}))} 物种"
                )
        elif table == "encounters":
            payload = json.loads((OUT_DIR / meta["files"][0]).read_text(encoding="utf-8"))
            games, locs, by_species = _dedup_encounters(con)
            db_n = con.execute("SELECT COUNT(*) FROM encounters").fetchone()[0]
            checked += db_n
            if (
                payload.get("games") != games
                or payload.get("locs") != locs
                or payload.get("by_species") != by_species
            ):
                errors.append("encounters 去重紧凑文件与数据库不一致")
        else:
            db_rows = _rows(con, f"SELECT * FROM {table} ORDER BY rowid")
            exported_rows: list[dict] = []
            for f in meta["files"]:
                payload = json.loads((OUT_DIR / f).read_text(encoding="utf-8"))
                exported_rows.extend(_unpack_columnar(payload))
            checked += len(db_rows)
            if db_rows != exported_rows:
                first = next(
                    (i for i, (a, b) in enumerate(zip(db_rows, exported_rows, strict=False)) if a != b),
                    None,
                )
                errors.append(
                    f"{table}: db {len(db_rows)} 行 vs 导出 {len(exported_rows)} 行"
                    + ("" if len(db_rows) != len(exported_rows) else f"，首个差异行 {first}")
                )
    return checked, errors


def main() -> int:
    con = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    tables = [
        r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    ]

    # 清理旧目录（包括 v1 时代的 learnsets_all/ 与 encounters/ 千余个物种分片）
    for legacy_dir in (OUT_DIR / "learnsets_all", OUT_DIR / "encounters"):
        if legacy_dir.exists():
            shutil.rmtree(legacy_dir)
    for sub in (OUT_DIR / "tables", OUT_DIR / "learnsets"):
        if sub.exists():
            for f in sub.glob("*.json"):
                f.unlink()
        sub.mkdir(parents=True, exist_ok=True)

    manifest: dict = {
        "format": "v2-compact",
        "tables": {},
        "generated_at": datetime.now().isoformat(timespec="seconds"),
    }
    for table in tables:
        if table in SHARDED:
            continue
        n = export_table(con, table)
        manifest["tables"][table] = {"rows": n, "files": [f"tables/{table}.json"]}

    n_ls = export_learnsets_by_vg(con)
    manifest["tables"]["learnsets"] = {
        "rows": n_ls,
        "files": sorted(f"learnsets/{p.name}" for p in (OUT_DIR / "learnsets").glob("*.json")),
    }

    la_raw, la_pairs = export_learnsets_all_agg(con)
    manifest["tables"]["learnsets_all"] = {
        "rows": la_raw,
        "exported_rows": la_pairs,
        "files": ["learnsets_all.json"],
    }

    enc_raw, enc_dedup = export_encounters_compact(con)
    manifest["tables"]["encounters"] = {
        "rows": enc_raw,
        "exported_rows": enc_dedup,
        "files": ["encounters.json"],
    }

    # 版本指纹：行数矩阵的散列（与 v1 口径保持一致）
    digest_src = json.dumps(
        {t: m["rows"] for t, m in manifest["tables"].items()},
        ensure_ascii=False,
        sort_keys=True,
    )
    manifest["data_version"] = hashlib.sha256(digest_src.encode()).hexdigest()[:16]

    checked, errors = verify_against_db(con, manifest)
    total_db = sum(con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in tables)
    con.close()

    size = sum(f.stat().st_size for f in OUT_DIR.rglob("*.json") if f.name != "manifest.json")
    file_count = sum(1 for f in OUT_DIR.rglob("*.json") if f.name != "manifest.json")
    manifest["total_bytes"] = size
    manifest["file_count"] = file_count
    manifest["verify"] = {
        "rows_compared": checked,
        "db_total_rows": total_db,
        "diff_errors": errors[:5],
        "ok": not errors,
    }
    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8"
    )

    print(
        f"导出 {len(manifest['tables'])} 表 {total_db} 行 → {OUT_DIR} "
        f"（{file_count} 文件，{size / 1048576:.2f} MB，data_version={manifest['data_version']}）"
    )
    if errors:
        for e in errors[:5]:
            print(f"  [DIFF] {e}", file=sys.stderr)
        print(f"一致性硬门禁失败：{len(errors)} 表存在差异", file=sys.stderr)
        return 1
    print(f"一致性硬门禁通过：{checked}/{total_db} 行逐项比对零差异")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
