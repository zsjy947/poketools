"""数据库与 curated 数据完整性测试（需先运行 scripts/build_db.py 与 scrape_52poke.py）。"""
import json
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "poketools.db"

pytestmark = pytest.mark.skipif(not DB.exists(), reason="先运行数据管线生成 poketools.db")


@pytest.fixture(scope="module")
def con():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    yield c
    c.close()


def test_games_and_dexes(con):
    games = {r["id"] for r in con.execute("SELECT id FROM games")}
    assert games == {"sword-shield", "brilliant-diamond-shining-pearl",
                     "legends-arceus", "scarlet-violet", "legends-za"}
    dexes = {r["id"]: r["total"] for r in con.execute(
        """SELECT d.id, COUNT(e.species_id) AS total FROM regional_dexes d
           LEFT JOIN dex_entries e ON e.dex_id = d.id GROUP BY d.id""")}
    assert dexes["galar"] == 400 and dexes["paldea"] == 400
    assert dexes["hisui"] == 242
    assert dexes["sinnoh"] == 151  # BDSP 神奥图鉴（同 DP 的 151 只，非白金 210）
    assert len(dexes) == 10


def test_species_names_zh(con):
    missing = con.execute(
        "SELECT COUNT(*) FROM species WHERE name_zh IS NULL OR name_zh=''").fetchone()[0]
    assert missing == 0


def test_forms_stats_and_ev(con):
    row = con.execute("SELECT * FROM forms WHERE species_id=906 AND is_default=1").fetchone()
    assert (row["hp"], row["atk"], row["def"], row["spa"], row["spd"], row["spe"]) == (40, 61, 54, 45, 45, 65)
    assert row["ev_spe"] == 1 and row["types"] == "草"


def test_learnsets_coverage(con):
    # 每个目标版本组都有学习集数据（vg30=Z-A 来自 52poke 抓取；vg32 是 Champions 数据，不导入）
    vgs = {r["vg"] for r in con.execute("SELECT DISTINCT vg FROM learnsets")}
    assert {20, 23, 24, 25, 30} <= vgs
    # 蛋招式存在于有生蛋机制的游戏
    for vg in (20, 23, 25):
        n = con.execute("SELECT COUNT(*) FROM learnsets WHERE vg=? AND method='egg'", (vg,)).fetchone()[0]
        assert n > 1000
    # Z-A 学习集带精通等级
    assert con.execute(
        "SELECT COUNT(*) FROM learnsets WHERE vg=30 AND method='level-up' AND mastery IS NOT NULL"
    ).fetchone()[0] > 300


def test_get_methods_coverage(con):
    for game, dex in [("scarlet-violet", "paldea"), ("sword-shield", "galar"),
                      ("legends-arceus", "hisui"), ("legends-za", "lumiose-city")]:
        total = con.execute("SELECT COUNT(*) FROM dex_entries WHERE dex_id=?", (dex,)).fetchone()[0]
        cov = con.execute(
            """SELECT COUNT(DISTINCT de.species_id) FROM dex_entries de
               JOIN get_methods g ON g.species_id=de.species_id AND g.game=?
               WHERE de.dex_id=?""", (game, dex)).fetchone()[0]
        assert cov / total > 0.9, f"{game} 捕捉方式覆盖率过低: {cov}/{total}"


def test_flavor_coverage(con):
    # 每个游戏至少 200 条图鉴描述
    for game in ("sword-shield", "legends-arceus", "scarlet-violet", "legends-za"):
        n = con.execute("SELECT COUNT(DISTINCT species_id) FROM dex_flavor WHERE game=?",
                        (game,)).fetchone()[0]
        assert n >= 200, f"{game} 图鉴描述过少: {n}"


def test_tm_how(con):
    assert con.execute("SELECT COUNT(*) FROM tm_how WHERE vg=25").fetchone()[0] >= 190
    assert con.execute("SELECT COUNT(*) FROM tm_how WHERE vg=20").fetchone()[0] >= 190
    row = con.execute(
        """SELECT t.how, t.materials FROM tm_how t JOIN moves m ON m.id=t.move_id
           WHERE t.vg=25 AND m.name_zh='猛撞'""").fetchone()
    assert row and "西第１区" in row["how"] and "LP" in row["materials"]


def test_sandwiches(con):
    n = con.execute("SELECT COUNT(*) FROM sandwiches").fetchone()[0]
    assert n >= 150
    row = con.execute("SELECT * FROM sandwiches WHERE no=1").fetchone()
    assert row["name"] == "火腿黄油三明治"
    effects = json.loads(row["effects"])
    powers = {e["power"] for e in effects}
    assert "遭遇力" in powers and "捕获力" in powers
    assert all(e["level"] in (1, 2, 3) for e in effects)


def test_dex_default_forms(con):
    # 洗翠图鉴的洗翠形态种全命中（卡蒂狗=洗翠、六尾=阿罗拉）
    rows = {r["species_id"]: r["form_id"] for r in con.execute(
        "SELECT species_id, form_id FROM dex_default_forms WHERE dex_id='hisui'")}
    hisui_forms = {r["species_id"]: r["identifier"] for r in con.execute(
        "SELECT species_id, identifier FROM forms WHERE identifier LIKE '%-hisui'")}
    assert all(rows.get(s) for s in hisui_forms)
    g = con.execute("""SELECT f.identifier FROM dex_default_forms d
                       JOIN forms f ON f.id=d.form_id
                       WHERE d.dex_id='galar' AND d.species_id=52""").fetchone()
    assert g["identifier"] == "meowth-galar"
    k = con.execute("""SELECT f.identifier FROM dex_default_forms d
                       JOIN forms f ON f.id=d.form_id
                       WHERE d.dex_id='kitakami' AND d.species_id=901""").fetchone()
    assert k["identifier"] == "ursaluna-bloodmoon"


def test_data_completeness_regressions(con):
    # 1. 五作图鉴物种 100% 有 get_methods（含 multi-form |form=...| 行）
    for game, dexes in [
        ("sword-shield", ("galar", "isle-of-armor", "crown-tundra")),
        ("brilliant-diamond-shining-pearl", ("sinnoh",)),
        ("legends-arceus", ("hisui",)),
        ("scarlet-violet", ("paldea", "kitakami", "blueberry")),
        ("legends-za", ("lumiose-city", "hyperspace")),
    ]:
        ph = ",".join("?" * len(dexes))
        missing = con.execute(
            f"""SELECT COUNT(DISTINCT de.species_id) FROM dex_entries de
                WHERE de.dex_id IN ({ph})
                  AND NOT EXISTS (
                      SELECT 1 FROM get_methods g WHERE g.species_id=de.species_id AND g.game=?
                  )""",
            (*dexes, game),
        ).fetchone()[0]
        assert missing == 0, f"{game} 存在 {missing} 种缺少 get_methods"

    # 2. 五作图鉴物种 100% 有 dex_flavor 或 form_flavor（含樱花儿/密勒顿/斯魔茶）
    for game, dexes in [
        ("sword-shield", ("galar", "isle-of-armor", "crown-tundra")),
        ("brilliant-diamond-shining-pearl", ("sinnoh",)),
        ("legends-arceus", ("hisui",)),
        ("scarlet-violet", ("paldea", "kitakami", "blueberry")),
        ("legends-za", ("lumiose-city", "hyperspace")),
    ]:
        ph = ",".join("?" * len(dexes))
        missing = con.execute(
            f"""SELECT COUNT(DISTINCT de.species_id) FROM dex_entries de
                WHERE de.dex_id IN ({ph})
                  AND NOT EXISTS (SELECT 1 FROM dex_flavor df WHERE df.species_id=de.species_id AND df.game=?)
                  AND NOT EXISTS (
                      SELECT 1 FROM form_flavor ff JOIN forms f ON f.id=ff.form_id
                      WHERE f.species_id=de.species_id AND ff.game=?
                  )""",
            (*dexes, game, game),
        ).fetchone()[0]
        assert missing == 0, f"{game} 存在 {missing} 种同时缺少 dex_flavor 与 form_flavor"

    # 3. learnsets 零 NULL method，洛托姆换装招式与 Z-A(vg30) 均同步进 learnsets_all
    assert con.execute("SELECT COUNT(*) FROM learnsets WHERE method IS NULL").fetchone()[0] == 0
    assert con.execute(
        "SELECT COUNT(*) FROM learnsets WHERE form_id=10009 AND move_id=56 AND vg IN (20, 25)"
    ).fetchone()[0] == 2
    assert con.execute("SELECT COUNT(*) FROM learnsets_all WHERE vg=30").fetchone()[0] > 15000

    # 4. move_flavor 不被剑盾「无法使用这个招式」占位覆盖，且与 moves.effect_zh 同步
    assert con.execute(
        "SELECT COUNT(*) FROM move_flavor WHERE text LIKE '无法使用这个招式%'"
    ).fetchone()[0] == 0
    assert con.execute(
        """SELECT COUNT(*) FROM moves m JOIN move_flavor mf ON mf.move_id=m.id
           WHERE (m.effect_zh IS NULL OR m.effect_zh='') AND mf.text != ''"""
    ).fetchone()[0] == 0

    # 5. BDSP machines 恰好 100 条无重复，且 SwSh TM00 存在
    assert con.execute("SELECT COUNT(*) FROM machines WHERE vg=23").fetchone()[0] == 100
    assert con.execute(
        "SELECT how FROM tm_how WHERE vg=20 AND machine_number=0"
    ).fetchone() is not None

    # 6. forms 特性无数字 ID 退化，312 鳗鳗高升 / 313 火焰鬃毛已入库
    assert con.execute(
        "SELECT COUNT(*) FROM forms WHERE abilities GLOB '*[0-9]*' OR hidden_abilities GLOB '*[0-9]*'"
    ).fetchone()[0] == 0
    ab312 = con.execute("SELECT name_zh, effect FROM abilities WHERE ability_id=312").fetchone()
    assert ab312 and ab312["name_zh"] == "鳗鳗高升" and ab312["effect"]
    ab313 = con.execute("SELECT name_zh FROM abilities WHERE ability_id=313").fetchone()
    assert ab313 and ab313["name_zh"] == "火焰鬃毛"

    # 7. 进化地点中文补全（死神板 沙尘洼地）
    evo867 = con.execute(
        "SELECT location FROM evolutions WHERE from_species=562 AND to_species=867"
    ).fetchone()
    assert evo867 and evo867["location"] == "沙尘洼地"
