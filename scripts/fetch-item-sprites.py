#!/usr/bin/env python3
"""Traz os sprites dos itens (Itemdex, D46) do PokeAPI/sprites num commit fixo para assets/sprites/items.

Só os que assets/data/items usa, mais os discos dos TMs por tipo (tm-<tipo>, hm-<tipo>). O item sem sprite no PokeAPI
fica sem arquivo (o app mostra o ícone da categoria). Grava assets/sprites/items/SHA256SUMS.
Uso: python3 -I scripts/fetch-item-sprites.py          (precisa do git; roda só quando os dados ou o commit mudam)
     python3 -I scripts/fetch-item-sprites.py --check  (sem rede: confere os arquivos com o SHA256SUMS)
"""
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

COMMIT = "d7b009d97244ac1454f6ef44ed808ad5b9f8edab"  # PokeAPI/sprites
REPO = "https://github.com/PokeAPI/sprites"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "assets" / "data" / "items"
OUT = ROOT / "assets" / "sprites" / "items"
LARGEST = 96
CLONE = Path.home() / ".cache" / "traderock" / "item-sprites"
Image = None
SAFE = re.compile(r"[a-z0-9-]{1,64}")


def candidates(slug):
    """Nomes do arquivo no PokeAPI/sprites; os cristais Z têm o de segurar e o da bolsa."""
    return (slug, f"{slug}--held", f"{slug}--bag")


def git(*args):
    return subprocess.run(["git", "-C", CLONE, *args], check=True, capture_output=True, text=True).stdout


def save(source, target):
    """Copia; os da Gen 8 e 9 vêm com 160 pixels e 20 KB cada: diminuem para 96 pixels e 256 cores (cerca de um sexto)."""
    with Image.open(source) as image:
        if max(image.size) <= LARGEST:
            shutil.copyfile(source, target)
            return
        small = image.convert("RGBA")
        small.thumbnail((LARGEST, LARGEST), Image.Resampling.LANCZOS)
        small.quantize(256, Image.Quantize.FASTOCTREE).save(target, optimize=True)


def fetch():
    global Image
    from PIL import Image  # só para trazer de novo: python3 -m pip install pillow
    slugs = {i["slug"] for path in DATA.glob("*.json") for i in json.loads(path.read_text("utf-8"))["items"] if i["category"] != "machines"}
    if not (CLONE / ".git").exists():
        subprocess.run(["git", "clone", "--filter=blob:none", "--no-checkout", "--depth=1", REPO, CLONE], check=True)
    if git("rev-parse", "HEAD").strip() != COMMIT:
        git("fetch", "--filter=blob:none", "--depth=1", "origin", COMMIT)
    git("sparse-checkout", "set", "--no-cone", "/sprites/items/*.png")
    git("checkout", "--detach", COMMIT)
    source = CLONE / "sprites" / "items"
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    missing = []
    for slug in sorted(slugs):
        found = next((p for name in candidates(slug) if (p := source / f"{name}.png").is_file() and not p.is_symlink()), None)
        if found and SAFE.fullmatch(slug) and found.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n":
            save(found, OUT / f"{slug}.png")
        else:
            missing.append(slug)
    for disc in sorted(source.glob("[th]m-*.png")):
        if disc.stem != "tm-case":
            shutil.copyfile(disc, OUT / disc.name)
    files = sorted(OUT.glob("*.png"))
    (OUT / "SHA256SUMS").write_text("".join(f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n" for f in files), "utf-8")
    print(f"{len(files)} sprites, {sum(f.stat().st_size for f in files) / 1024:.0f} KB; {len(missing)} itens sem sprite")


def check():
    wanted = dict(reversed(line.split("  ")) for line in (OUT / "SHA256SUMS").read_text("utf-8").splitlines())
    have = {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in OUT.glob("*.png")}
    if wanted != have:
        sys.exit("assets/sprites/items não bate com o SHA256SUMS")


if __name__ == "__main__":
    check() if "--check" in sys.argv[1:] else fetch()
