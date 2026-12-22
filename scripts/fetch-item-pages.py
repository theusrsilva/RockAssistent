#!/usr/bin/env python3
"""Baixa as fontes dos locais dos itens (Itemdex) para o cache, uma página por vez e com pausa.

Só quem regrava os dados usa este script (depois dele vem o scripts/build-items.py); o app nunca baixa nada.
- Serebii: a página de cada item da ItemDex deles e a tabela de TMs de cada jogo, em ~/.cache/traderock/serebii.
- pret (decompilações das Gens 1 a 4): clones rasos nos commits fixos, em ~/.cache/traderock/pret.
O que já está no cache não é baixado de novo. Se o site recusar (401, 403 ou 429), o script para na hora.
Uso: scripts/fetch-item-pages.py [--serebii] [--pret]   (sem opção: os dois)
"""
import argparse
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import urllib.robotparser
from pathlib import Path

CACHE = Path.home() / ".cache" / "traderock"
SEREBII = "https://www.serebii.net"
USER_AGENT = "item-facts-fetcher/1.0"
PAUSE = 0.7

# Tabelas de TMs (HMs e TRs) com o lugar de cada um; as Gens 1 a 3 vêm da pret.
MACHINE_PAGES = (
    "diamondpearl/tmhm", "platinum/tmhm", "heartgoldsoulsilver/tmhm", "blackwhite/tmhm", "black2white2/tmhm", "xy/tmhm",
    "omegarubyalphasapphire/tmhm", "sunmoon/tm", "ultrasunultramoon/tm", "letsgopikachueevee/tms", "swordshield/tm",
    "swordshield/tr", "brilliantdiamondshiningpearl/tms", "scarletviolet/tm", "legendsz-a/tm",
)

# Índices por jogo: trazem itens que a lista geral ainda não tem.
GAME_PAGES = ("swordshield/items", "legendsarceus/items", "scarletviolet/items", "legendsz-a/items")

# Repositório da pret, commit e as pastas que interessam.
PRET = {
    "pokered": ("1982c0c7c5fee5ce28c6e3406cca1f4dc6b2b9c7", ["data", "scripts", "constants"]),
    "pokeyellow": ("b452f2ab07185075140061c5084ab866d5e4a794", ["data", "scripts", "constants"]),
    "pokegold": ("c44dc94067075f80e4d890cb06687440c9f34ce0", ["data", "maps", "constants", "engine/events"]),
    "pokecrystal": ("d3fbbe803e2f899c4edb16090cee2b746ccbf42c", ["data", "maps", "constants", "engine/events"]),
    "pokeruby": ("5784633ce4ef7ade1a7f2d2d0c288e3d5e6cdd7f", ["data", "src/data", "include/constants"]),
    "pokeemerald": ("6794a61d4d2d1efdc5a8002bd0fd05ac2a06f516", ["data", "src/data", "include/constants"]),
    "pokefirered": ("ce6406d8c2eaf46d543c8a2606de0c3cb1951982", ["data", "src/data", "include/constants"]),
}


def serebii():
    folder = CACHE / "serebii"
    folder.mkdir(parents=True, exist_ok=True)
    robots = urllib.robotparser.RobotFileParser()
    robots.parse(request("/robots.txt").decode("latin-1").splitlines())

    def page(path):
        target = folder / (path.strip("/").replace("/", "__") + ".html")
        if target.exists():
            return target.read_text("latin-1")
        if not robots.can_fetch(USER_AGENT, f"{SEREBII}{path}"):
            print(f"robots.txt não deixa: {path}", file=sys.stderr)
            return ""
        time.sleep(PAUSE)
        try:
            body = request(path)
        except urllib.error.HTTPError as error:
            if error.code != 404:
                sys.exit(f"o site recusou {path} ({error.code}): parei")
            body = b""  # guarda vazio para não pedir de novo
        target.write_bytes(body)
        return body.decode("latin-1")

    paths = set(re.findall(r"/itemdex/[^\"/<>\s]+\.shtml", page("/itemdex/")))
    for name in GAME_PAGES:
        paths |= set(re.findall(r"/itemdex/[^\"/<>\s]+\.shtml", page(f"/{name}.shtml")))
    for name in MACHINE_PAGES:
        page(f"/{name}.shtml")
    for i, path in enumerate(sorted(paths)):
        page(path)
        if i % 100 == 0:
            print(f"{i}/{len(paths)}", flush=True)


def request(path):
    call = urllib.request.Request(SEREBII + urllib.request.quote(path, safe="/.'-!&;"), headers={"User-Agent": USER_AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(call, timeout=60) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 3:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == 3:
                raise
        time.sleep(5 * (attempt + 1))


def pret():
    for repo, (commit, folders) in PRET.items():
        target = CACHE / "pret" / repo
        git = ["git", "-C", str(target)]
        if (target / ".git").exists() and subprocess.run([*git, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip() == commit:
            subprocess.run([*git, "sparse-checkout", "set", *folders], check=True)
            continue
        target.mkdir(parents=True, exist_ok=True)
        subprocess.run([*git, "init", "-q"], check=True)
        subprocess.run([*git, "sparse-checkout", "set", *folders], check=True)
        subprocess.run([*git, "fetch", "-q", "--depth", "1", "--filter=blob:none", f"https://github.com/pret/{repo}", commit], check=True)
        subprocess.run([*git, "checkout", "-q", "FETCH_HEAD"], check=True)
        print(repo, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--serebii", action="store_true")
    parser.add_argument("--pret", action="store_true")
    options = parser.parse_args()
    if options.pret or not options.serebii:
        pret()
    if options.serebii or not options.pret:
        serebii()
