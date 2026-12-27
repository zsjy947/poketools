"""scripts/sync_zh_patches.py 与 scripts/package_release.py 单元测试。"""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pytest

from scripts import package_release
from scripts import sync_zh_patches as szp

ROOT = Path(__file__).resolve().parent.parent
REAL_DB = ROOT / "data" / "poketools.db"


def _make_sample_db(db_path: Path) -> None:
    con = sqlite3.connect(db_path)
    con.executescript(
        """
        CREATE TABLE species (
            id INTEGER PRIMARY KEY,
            identifier TEXT,
            name_zh TEXT
        );
        CREATE TABLE forms (
            id INTEGER PRIMARY KEY,
            species_id INTEGER,
            identifier TEXT,
            form_label TEXT,
            is_default INTEGER,
            is_mega INTEGER
        );
        CREATE TABLE items (
            id INTEGER PRIMARY KEY,
            identifier TEXT,
            name_zh TEXT
        );
        CREATE TABLE abilities (
            ability_id INTEGER PRIMARY KEY,
            name_zh TEXT,
            effect TEXT
        );
        CREATE TABLE moves (
            id INTEGER PRIMARY KEY,
            identifier TEXT,
            name_zh TEXT
        );

        INSERT INTO species VALUES (1, 'raichu', '雷丘');
        INSERT INTO species VALUES (2, 'rotom', '洛托姆');
        INSERT INTO species VALUES (3, 'minior', '小陨星');

        INSERT INTO forms VALUES (1, 1, 'raichu', '', 1, 0);
        INSERT INTO forms VALUES (2, 1, 'raichu-alola', '阿罗拉的样子', 0, 0);
        INSERT INTO forms VALUES (3, 2, 'rotom-heat', '加热洛托姆', 0, 0);
        INSERT INTO forms VALUES (4, 1, 'raichu-mega-x', '超级进化Ｘ', 0, 1);

        INSERT INTO items VALUES (1, 'abomasite', '暴雪王进化石');
        INSERT INTO items VALUES (2, 'leftovers', '吃剩的东西');
        INSERT INTO items VALUES (3, 'eevium-z--held', '伊布Ｚ');
        INSERT INTO items VALUES (4, 'mystery-item', 'Mystery Item');

        INSERT INTO abilities VALUES (1, '静电', '接触时可能麻痹');
        INSERT INTO abilities VALUES (2, '', '');

        INSERT INTO moves VALUES (1, 'thunderbolt', '十万伏特');
        """
    )
    con.commit()
    con.close()


def _make_sample_ts(tmp_path: Path) -> tuple[Path, Path, Path]:
    zh_gen = tmp_path / "zh-gen.ts"
    zh_gen.write_text(
        """
export const ZH_SPECIES_GEN: Record<string, string> = {
  raichualola: "雷丘阿罗拉的样子",
  miniormeteor: "小碎钻流星的样子",
  unknownonly: "未知形态",
};

export const ZH_ITEMS_GEN: Record<string, string> = {
  abomasite: "暴雪王进化石",
  leftovers: "剩饭",
  onlyinzhgen: "仅补丁道具",
};
""",
        encoding="utf-8",
    )

    zh_patch = tmp_path / "zh-patch.ts"
    zh_patch.write_text(
        """
export const ZH_ITEM_DESC: Record<string, string> = {
  leftovers: "每回合回复 1/16 HP。",
};

export const ZH_PATCH: Record<string, string> = {
  noability: "无特性",
  leftovers: "吃剩的东西",
};
""",
        encoding="utf-8",
    )

    battle_items = tmp_path / "battle-items.ts"
    battle_items.write_text(
        """
export const BATTLE_ITEM_IDS: ReadonlySet<string> = new Set([
  "abomasite",
  "eeviumz",
  "mysteryitem",
  "legacyberry",
]);
""",
        encoding="utf-8",
    )
    return zh_gen, zh_patch, battle_items


def test_to_id_and_has_zh() -> None:
    assert szp.to_id("Charizard-Mega-X") == "charizardmegax"
    assert szp.to_id("Tapu Koko") == "tapukoko"
    assert szp.has_zh("雷丘") is True
    assert szp.has_zh("Pikachu") is False
    assert szp.has_zh("") is False


def test_audit_detects_matches_divergences_and_aliases(tmp_path: Path) -> None:
    db = tmp_path / "poketools.db"
    _make_sample_db(db)
    zh_gen, zh_patch, battle_items = _make_sample_ts(tmp_path)

    report = szp.audit_translations(db, zh_gen, zh_patch, battle_items)

    # ZH_ITEMS_GEN: abomasite matched, leftovers divergent, onlyinzhgen missing in DB
    zi = report["zh_items_gen"]
    assert zi["matched"] == 1
    assert zi["missing_in_db"] == ["onlyinzhgen"]
    assert zi["divergent"] == [{"id": "leftovers", "ts_zh": "剩饭", "db_zh": "吃剩的东西"}]

    # ZH_SPECIES_GEN: raichualola matched, miniormeteor prefix mismatch against 小陨星
    zs = report["zh_species_gen"]
    assert zs["matched_exact"] == 1
    assert any(
        d["id"] == "miniormeteor" and d["reason"] == "base_species_prefix_mismatch"
        for d in zs["divergent"]
    )

    # BATTLE_ITEM_IDS: eeviumz resolved via --held alias; mysteryitem lacks zh; legacyberry missing in DB
    bi = report["battle_items"]
    assert bi["in_db"] == 3
    assert bi["via_alias"] == 1
    assert bi["db_missing_zh"] == ["mysteryitem"]
    assert bi["missing_in_db"] == [{"id": "legacyberry", "in_zh_gen": False, "in_zh_patch": False}]

    # Non-default non-mega DB form without ZH_SPECIES_GEN entry (rotom-heat uses form_label without dup prefix)
    assert report["db_forms_without_zh_gen"] == {"rotomheat": "加热洛托姆"}


def test_cli_check_report_json_and_export_missing(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    db = tmp_path / "poketools.db"
    _make_sample_db(db)
    zh_gen, zh_patch, battle_items = _make_sample_ts(tmp_path)

    report_out = tmp_path / "report.json"
    missing_out = tmp_path / "missing.json"

    rc = szp.main(
        [
            "--db",
            str(db),
            "--zh-gen",
            str(zh_gen),
            "--zh-patch",
            str(zh_patch),
            "--battle-items",
            str(battle_items),
            "--check",
            "--report-json",
            str(report_out),
            "--export-missing",
            str(missing_out),
        ]
    )
    assert rc == 0
    stdout = capsys.readouterr().out
    assert "[ZH_ITEMS_GEN]" in stdout
    assert "[BATTLE_ITEM_IDS]" in stdout

    report_data = json.loads(report_out.read_text(encoding="utf-8"))
    missing_data = json.loads(missing_out.read_text(encoding="utf-8"))
    assert report_data["summary"]["ts"]["zh_items_gen"] == 3
    assert "leftovers" in missing_data["zh_items_divergent"]
    assert missing_data["db_forms_without_zh_gen"] == {"rotomheat": "加热洛托姆"}

    # --strict returns 1 when divergences / db_missing_zh exist
    rc_strict = szp.main(
        [
            "--db",
            str(db),
            "--zh-gen",
            str(zh_gen),
            "--zh-patch",
            str(zh_patch),
            "--battle-items",
            str(battle_items),
            "--check",
            "--strict",
        ]
    )
    assert rc_strict == 1


@pytest.mark.skipif(not REAL_DB.is_file(), reason="data/poketools.db 未生成")
def test_real_repo_audit_runs_cleanly() -> None:
    report = szp.audit_translations()
    assert report["summary"]["db"]["species"] == 1025
    assert report["zh_items_gen"]["divergent"] == []
    assert report["zh_items_gen"]["non_zh"] == []
    assert report["zh_species_gen"]["non_zh"] == []
    assert report["battle_items"]["db_missing_zh"] == []


def test_package_release_standard_and_lite_coexist(tmp_path: Path) -> None:
    target = tmp_path / "target"
    nsis_dir = target / "bundle" / "nsis"
    nsis_dir.mkdir(parents=True)
    (nsis_dir / "宝可梦工具助手_1.0.2_x64-setup.exe").write_bytes(b"setup-full")
    (target / "poketools-app.exe").write_bytes(b"portable-full")

    release = tmp_path / "release"
    lines_std = package_release.archive_release(target, release, "1.0.2", lite=False)
    assert len(lines_std) == 2
    assert (release / "宝可梦工具助手_1.0.2_x64-setup.exe").is_file()
    assert (release / "宝可梦工具助手_1.0.2_x64-portable.exe").is_file()

    # Lite build archives alongside standard build without overwriting it
    (nsis_dir / "宝可梦工具助手_1.0.2_x64-setup.exe").write_bytes(b"setup-lite")
    (target / "poketools-app.exe").write_bytes(b"portable-lite")
    lines_lite = package_release.archive_release(target, release, "1.0.2", lite=True)
    assert len(lines_lite) == 4
    assert (release / "宝可梦工具助手_1.0.2_x64-lite-setup.exe").read_bytes() == b"setup-lite"
    assert (release / "宝可梦工具助手_1.0.2_x64-lite-portable.exe").read_bytes() == b"portable-lite"
    assert (release / "宝可梦工具助手_1.0.2_x64-setup.exe").read_bytes() == b"setup-full"
    sums = (release / "SHA256SUMS").read_text(encoding="utf-8")
    assert "宝可梦工具助手_1.0.2_x64-lite-setup.exe" in sums
    assert "宝可梦工具助手_1.0.2_x64-setup.exe" in sums
