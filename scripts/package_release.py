"""发布归档：把 Tauri 构建产物从 src-tauri/target 拷到仓库 release/ 并重算 SHA256SUMS。

用法：
  python scripts/package_release.py          # 标准全量版归档
  python scripts/package_release.py --lite   # 精简静态精灵版归档（先 POKETOOLS_LITE_SPRITES=1 npx tauri build）
前置：cd web && npx tauri build（产物在 src-tauri/target/release/，Tauri 固定输出位置）。
产物映射：
  标准版：
    bundle/nsis/宝可梦工具助手_{ver}_x64-setup.exe  -> release/宝可梦工具助手_{ver}_x64-setup.exe
    poketools-app.exe                               -> release/宝可梦工具助手_{ver}_x64-portable.exe
  精简版（--lite）：
    bundle/nsis/宝可梦工具助手_{ver}_x64-setup.exe  -> release/宝可梦工具助手_{ver}_x64-lite-setup.exe
    poketools-app.exe                               -> release/宝可梦工具助手_{ver}_x64-lite-portable.exe
SHA256SUMS 覆盖 release/ 下全部 宝可梦工具助手_* 文件（标准版与精简版共存，重跑全量重算）。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "web" / "src-tauri" / "target" / "release"
RELEASE = ROOT / "release"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def archive_release(
    target: Path,
    release: Path,
    version: str,
    *,
    lite: bool = False,
) -> list[str]:
    nsis_src = target / "bundle" / "nsis" / f"宝可梦工具助手_{version}_x64-setup.exe"
    portable_src = target / "poketools-app.exe"
    missing = [str(p) for p in (nsis_src, portable_src) if not p.exists()]
    if missing:
        hint = "POKETOOLS_LITE_SPRITES=1 npx tauri build" if lite else "npx tauri build"
        sys.exit(f"产物缺失（先 cd web && {hint}）：\n  " + "\n  ".join(missing))

    release.mkdir(exist_ok=True)
    suffix = "x64-lite" if lite else "x64"
    nsis_dst = release / f"宝可梦工具助手_{version}_{suffix}-setup.exe"
    portable_dst = release / f"宝可梦工具助手_{version}_{suffix}-portable.exe"
    shutil.copy2(nsis_src, nsis_dst)
    shutil.copy2(portable_src, portable_dst)

    lines = []
    for f in sorted(release.glob("宝可梦工具助手_*")):
        if f.is_file():
            lines.append(f"{sha256(f)}  {f.name}")
    (release / "SHA256SUMS").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return lines


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="归档 Tauri Windows 发布包到 release/ 并重算 SHA256SUMS"
    )
    parser.add_argument(
        "--lite",
        action="store_true",
        help="归档为精简精灵版文件名（_x64-lite-setup.exe / _x64-lite-portable.exe）",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    version = json.loads(
        (ROOT / "web" / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8")
    )["version"]
    lines = archive_release(TARGET, RELEASE, version, lite=args.lite)
    for line in lines:
        print(line)
    mode = "精简版 (--lite)" if args.lite else "标准版"
    print(f"归档完成（{mode}） -> {RELEASE}")


if __name__ == "__main__":
    main()
