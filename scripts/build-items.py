#!/usr/bin/env python3
"""Monta assets/data/items/<jogo>.json (Itemdex, D46) com o que já está no cache; não acessa a rede.

Entradas:
- a lista de itens de cada jogo pelo PKHeX:  dotnet run scripts/dump-items.cs > pkhex.json
- os CSVs do PokeAPI (scripts/build-dex.py), as decompilações da pret e as páginas da Serebii (scripts/fetch-item-pages.py)
- as nossas áreas (assets/data/areas) e os guias de TMs (content/pt-BR/guides/games/<jogo>/tms.md), que servem de segunda fonte
Fontes dos lugares: pret nas Gens 1 a 3; Serebii no resto e no que a pret não traz. No fim imprime a cobertura por jogo.
Uso: python3 -I scripts/build-items.py --pkhex pkhex.json [--report cobertura.json]
"""
import argparse
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from itemdata import areas, machines, methods, names, pret, serebii  # noqa: E402

CACHE = Path.home() / ".cache" / "traderock"
OUT = ROOT / "assets" / "data" / "items"
VERSIONS = {}
for pair in serebii.VERSIONS.values():
    key, version = pair.split()
    if not version.startswith("*") and version not in VERSIONS.setdefault(key, []):
        VERSIONS[key].append(version)

PRET = {
    "rb": ("pokered", lambda r: pret.gen1(r, {"_RED": "red", "_BLUE": "blue"}), pret.gen1_prices),
    "y": ("pokeyellow", lambda r: pret.gen1(r, {}), pret.gen1_prices),
    "gs": ("pokegold", lambda r: pret.gen2(r, {"_GOLD": "gold", "_SILVER": "silver"}), pret.gen2_prices),
    "c": ("pokecrystal", lambda r: pret.gen2(r, {}), pret.gen2_prices),
    "rs": ("pokeruby", lambda r: pret.gen3(r, {"RUBY": "ruby", "SAPPHIRE": "sapphire"}), pret.gen3_prices),
    "e": ("pokeemerald", lambda r: pret.gen3(r, {}), pret.gen3_prices),
    "frlg": ("pokefirered", lambda r: pret.gen3(r, {"FIRERED": "firered", "LEAFGREEN": "leafgreen"}, berries=False), pret.gen3_prices),
}
UNREACHABLE = {"UNUSED_MAP_6F"}  # mapas que o jogo guarda, mas aonde não se chega
MISSION_FOLDERS = {"legendsarceus", "legendsz-a"}  # links de missão da Serebii
COUNTED = ("ground", "hidden", "found", "tree", "berry_tree")
# Jeitos da decompilação que viram os mesmos códigos da Serebii: método -> (método, condição).
SAME = {"shards": ("exchange", None), "craft": ("crafting", None), "gift_random": ("gift", "random")}
OPEN_TABLES = ("sv", "za")  # a tabela destes ainda tem buraco (diz que o SV não tem o Leader's Crest): "não" não conta
PAGE_NAMES = {"paralyze-heal": "Parlyze Heal"}  # como a Serebii escreve
HOLDER_GAMES = ("pla", "sv", "za")  # onde o PKHeX não diz o que os selvagens seguram


def commit():
    text = (ROOT / "scripts" / "build-dex.py").read_text("utf-8")
    return re.search(r'^COMMIT = "([0-9a-f]{40})"', text, re.M)[1]


def pages(folder):
    """nome sem espaços -> página da Serebii."""
    found = {}
    for path in sorted(folder.glob("itemdex__*.html")):
        if (text := path.read_text("latin-1")) and (page := serebii.parse(text)).name:
            found.setdefault(names.squash(page.name), page)
    return found


def entry(method, area=None, place=None, condition=None, cost=None, versions=()):
    return (method, area, place, condition, cost, tuple(versions))


def without_area(spot, area):
    """"Celadon City Department Store 4F" na Celadon City vira "Department Store 4F"."""
    words, name = spot.split(), names.squash(area)
    for n in range(1, len(words)):
        if names.squash(" ".join(words[:n])) == name:
            return " ".join(words[n:])
    return spot


def from_pret(game, index):
    """(número do item -> lugares, número -> preço) da decompilação."""
    repo, read, prices = PRET[game]
    root = CACHE / "pret" / repo
    places = collections.defaultdict(list)
    for f in read(root):
        if f.spot in UNREACHABLE:
            continue
        area = index.of_map(f.spot, f.place)
        spot = areas.readable(f.spot)
        if area and names.squash(spot) in (names.squash(index.names[area]), names.squash(area), names.squash(f.place or "-")):
            spot = None
        elif area:
            spot = without_area(spot, index.names[area])
        method, condition = SAME.get(f.method, (f.method, None))
        places[f.item].append(entry(method, area, spot, condition, cost=f.cost, versions=f.versions))
    return places, prices(root)


def from_serebii(game, page, index, species, missed):
    """(lugares, quem segura) de um item na página da Serebii."""
    found, holders = [], []
    for place, where in page.places.items():
        versions = [v for g, v in where if g == game]
        if not versions:
            continue
        name = place.name.strip()
        if all(v.startswith("*") for v in versions):
            found.append(entry("pokewalker", None, name or None))
            continue
        only = [v for v in VERSIONS[game] if v in versions]
        only = () if only == VERSIONS[game] else tuple(only)
        section = methods.section(place.section)
        noted, condition = methods.note(place.note)
        if section == "raid":
            found.append(entry("raid", versions=only))
            continue
        if section == "carried" or place.link.startswith("pokedex"):
            if (number := species.get(names.squash(name))) and game in HOLDER_GAMES:
                holders.append(number)
            continue
        area = index.find(name) if name else None
        spot = None
        if not area and (m := re.fullmatch(r"(.+?) \((.+)\)", name)):
            area, spot = index.find(m[1]), m[2]
        method = methods.phrase(name) if name and not area else None
        if section == "mission" or (not area and not method and place.link in MISSION_FOLDERS):
            method = "mission"
        if method:
            found.append(entry(method, None, name if method == "mission" else None, condition, versions=only))
        elif area or place.link:
            found.append(entry("shop" if place.shop else noted or "found", area, spot if area else name, condition, versions=only))
        elif name:
            missed[name] += 1
    return found, holders


def location(key, count, order):
    method, area, place, condition, cost, versions = key
    out = {"method": method}
    for field, value in (("area", area), ("place", place), ("condition", condition), ("cost", cost)):
        if value:
            out[field] = value
    if count > 1 and method in COUNTED:
        out["count"] = count
    if versions:
        out["versions"] = list(versions)
    return (order.get(area, 10_000), method, place or "", condition or "", versions), out


def check_pickup(game, slugs):
    if lost := set(pret.PICKUP.get(game, ())) - set(slugs):
        sys.exit(f"{game}: itens do Pickup que o jogo não tem: {sorted(lost)}")


def build(game, pkhex, pokeapi, serebii_pages, species):
    items = json.loads((ROOT / f"assets/data/areas/{game}.json").read_text("utf-8"))["items"]
    index = areas.AreaIndex(items)
    order = {a["id"]: a["order"] for a in items}
    pret_places, prices = from_pret(game, index) if game in PRET else ({}, {})
    machine_places = machines.read(CACHE / "serebii", game, index)
    guide = machines.guide(ROOT / f"content/pt-BR/guides/games/{game}/tms.md", index)
    merged, missed = {}, collections.Counter()
    for raw in pkhex:
        name = names.clean(raw["name"])
        slug, number = names.identify(name, pokeapi)
        known = merged.setdefault(slug, {"name": name, "number": number, "ids": [], "released": False,
                                         "category": names.category(slug, number, raw["pouch"], pokeapi)})
        known["ids"].append(raw["id"])
        known["released"] |= raw["released"]
    check_pickup(game, merged)
    result = []
    for slug, item in merged.items():
        found = [f for i in item["ids"] for f in pret_places.get(i, [])]
        if slug in pret.PICKUP.get(game, ()):
            found.append(entry("pickup"))
        verified, holders, page = bool(found), [], None
        for key in (item["name"], pokeapi.names.get(item["number"]) or "", slug, PAGE_NAMES.get(slug, slug)):
            page = page or serebii_pages.get(names.squash(key))
        if item["category"] == "machines" and not found:
            found = machine_places.get(slug, [])
            verified = any(f[1] in guide.get(slug, ()) for f in found)
        if page:
            others, holders = from_serebii(game, page, index, species, missed)
            found = found or others
            # Nas Gens 1 a 3 vale a tabela da decompilação.
            if game not in PRET and game in page.pickup and entry("pickup") not in found:
                found = [*found, entry("pickup")]
        # Material do SV: o nome é "<Pokémon> <parte>", e é esse Pokémon que o deixa.
        if game == "sv" and item["category"] == "materials" and not found and not holders:
            owner = next((species[k] for n in (2, 1) if (k := names.squash(" ".join(item["name"].split()[:n]))) in species), None)
            if owner:
                found, holders = [entry("drop")], [owner]
        price = next((prices[i] for i in item["ids"] if prices.get(i)), None)
        # Sem lugar: a tabela de jogos da Serebii diz se dá para ter o item neste. Quem segura (PKHeX) entra na hora, no app.
        nowhere = not found and not holders and item["category"] != "machines"
        there = page.attainable.get(game) if page else None
        status = "normal"
        if not item["released"]:
            status = "unreleased"
        elif nowhere and page and page.events and (item["category"] == "key" or not there):
            status = "event"
        elif nowhere and there is False and item["category"] != "key" and game not in OPEN_TABLES:
            status = "unreleased"
        ordered = sorted((location(k, n, order) for k, n in collections.Counter(found).items()), key=lambda p: p[0])
        # O PKHeX escreve "TM035" em todos os jogos; fica "TM35", como no resto do app.
        name = slug.upper() if item["category"] == "machines" else item["name"]
        out = {"slug": slug, "name": name, "item_id": item["number"], "pkhex_ids": item["ids"], "category": item["category"],
               "status": status, "verified": verified, "locations": [l for _, l in ordered]}
        if price:
            out["price"] = price
        if holders:
            out["holders"] = [{"species": s, "form": 0} for s in sorted(set(holders))]
        result.append(out)
    return result, missed


def summary(items):
    normal = [i for i in items if i["status"] == "normal"]
    lost = [i["slug"] for i in normal if not i["locations"] and "holders" not in i]
    links = [l for i in items for l in i["locations"]]
    return {"itens": len(items), "obteniveis": len(normal), "com_local": len(normal) - len(lost), "conferidos": sum(i["verified"] for i in normal),
            "locais": len(links), "com_area": sum("area" in l for l in links), "sem_local": lost}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pkhex", type=Path, required=True)
    parser.add_argument("--report", type=Path)
    options = parser.parse_args()
    pkhex = json.loads(options.pkhex.read_text("utf-8"))
    folder = CACHE / "pokeapi" / commit()
    pokeapi, species, serebii_pages = names.PokeApi(folder), names.species(folder), pages(CACHE / "serebii")
    OUT.mkdir(parents=True, exist_ok=True)
    report, missed = {}, collections.Counter()
    for game in VERSIONS:
        items, lost = build(game, pkhex[game], pokeapi, serebii_pages, species)
        missed += lost
        source = [f"https://github.com/pret/{PRET[game][0]}"] if game in PRET else []
        source += ["https://www.serebii.net/itemdex/", "https://github.com/PokeAPI/pokeapi", "https://github.com/kwsch/PKHeX (ItemStorage)",
                   "Gerado por scripts/build-items.py: não edite à mão."]
        body = ",\n".join("    " + json.dumps(i, ensure_ascii=False, separators=(",", ":")) for i in items)
        head = ",\n".join("    " + json.dumps(s, ensure_ascii=False) for s in source)
        (OUT / f"{game}.json").write_text(f'{{\n  "source": [\n{head}\n  ],\n  "items": [\n{body}\n  ]\n}}\n', "utf-8")
        r = report[game] = summary(items)
        print(f"{game:5} itens {r['itens']:5} obteníveis {r['obteniveis']:5} com local {r['com_local']:5} ({r['com_local'] / r['obteniveis']:.0%})"
              f" conferidos {r['conferidos']:4} locais {r['locais']:5} com área {r['com_area'] / max(1, r['locais']):.0%}")
    if options.report:
        options.report.write_text(json.dumps(report | {"frases_ignoradas": missed.most_common()}, ensure_ascii=False, indent=1), "utf-8")


if __name__ == "__main__":
    main()
