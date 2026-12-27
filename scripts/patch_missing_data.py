"""将补齐的官方简中缺失数据（genus_zh / move_flavor / SwSh TM00）幂等写入 poketools.db。"""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "poketools.db"

GENUS_PATCH = {
    1011: "糖苹果宝可梦",
    1012: "抹茶宝可梦",
    1013: "抹茶宝可梦",
    1014: "随从宝可梦",
    1015: "随从宝可梦",
    1016: "随从宝可梦",
    1017: "面具宝可梦",
    1018: "合金宝可梦",
    1019: "苹果大蛇宝可梦",
    1020: "悖谬宝可梦",
    1021: "悖谬宝可梦",
    1022: "悖谬宝可梦",
    1023: "悖谬宝可梦",
    1024: "太晶宝可梦",
    1025: "支配宝可梦",
}


def main() -> None:
    con = sqlite3.connect(DB)
    for sid, g in GENUS_PATCH.items():
        con.execute(
            "UPDATE species SET genus_zh = ? WHERE id = ? AND (genus_zh IS NULL OR genus_zh = '')",
            (g, sid),
        )

    move_cols = [r[1] for r in con.execute("PRAGMA table_info(moves)").fetchall()]
    flavor_col = (
        "effect_zh" if "effect_zh" in move_cols
        else ("flavor_zh" if "flavor_zh" in move_cols else ("flavor" if "flavor" in move_cols else None))
    )

    mf_path = ROOT / "data" / "curated" / "move_flavor_zh.json"
    if mf_path.exists():
        mf = json.loads(mf_path.read_text(encoding="utf-8"))
        for k, v in mf.items():
            mid = int(k)
            txt = (v["flavor_text"] if isinstance(v, dict) else str(v)).strip()
            con.execute("INSERT OR REPLACE INTO move_flavor VALUES (?, ?, 'zh')", (mid, txt))
            if flavor_col:
                con.execute(
                    f"UPDATE moves SET {flavor_col} = ? WHERE id = ? AND ({flavor_col} IS NULL OR {flavor_col} = '')",
                    (txt, mid),
                )

    con.execute(
        "INSERT OR REPLACE INTO tm_how VALUES (20, 0, 5, ?, '')",
        ("拳关市东侧宝可梦中心友好商店",),
    )
    con.commit()

    empty_genus = con.execute("SELECT COUNT(*) FROM species WHERE genus_zh IS NULL OR genus_zh = ''").fetchone()[0]
    mf_count = con.execute("SELECT COUNT(*) FROM move_flavor").fetchone()[0]
    tm00 = con.execute("SELECT * FROM tm_how WHERE vg = 20 AND machine_number = 0").fetchone()
    con.close()
    print(f"DB patched: empty_genus={empty_genus}, move_flavor={mf_count}, swsh_tm00={tm00}")


if __name__ == "__main__":
    main()
