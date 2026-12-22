"""Onde achar cada TM, HM e TR da Gen 4 em diante: as tabelas da Serebii e, como segunda fonte, os nossos guias."""
import re

from . import methods, serebii

PAGES = {
    "dp": ["diamondpearl__tmhm"], "pt": ["platinum__tmhm"], "hgss": ["heartgoldsoulsilver__tmhm"], "bw": ["blackwhite__tmhm"],
    "b2w2": ["black2white2__tmhm"], "xy": ["xy__tmhm"], "oras": ["omegarubyalphasapphire__tmhm"], "sm": ["sunmoon__tm"],
    "usum": ["ultrasunultramoon__tm"], "lgpe": ["letsgopikachueevee__tms"], "swsh": ["swordshield__tm", "swordshield__tr"],
    "bdsp": ["brilliantdiamondshiningpearl__tms"], "sv": ["scarletviolet__tm"], "za": ["legendsz-a__tm"],
}
MACHINE = re.compile(r">\s*(TM|HM|TR)0*(\d+)\s*</td>")


# Nome escrito errado na tabela -> o oficial.
OFFICIAL = {"Water Route 213": "Route 213", "Iron Mountain": "Iron Island", "Slowpoke's Well": "Slowpoke Well",
            "Seafoam Island Gym": "Seafoam Islands", "Moor of Iccirus": "Moor of Icirrus", "Dendimelle Town": "Dendemille Town",
            "Camphier Town": "Camphrier Town"}
# Lugares de verdade que não são uma área nossa: ficam pelo nome. O resto sem área é frase da página e sai.
SPOTS = {"Team Galactic Warehouse", "Team Plasma Frigate", "Aqua Hideout", "Ruins Maniac's Cave", "Amity Square", "Wild Area"}


def slug(kind, number):
    return f"{kind.lower()}{int(number):02}"


def cells(page):
    """(slug, célula do lugar) de cada TM da tabela."""
    starts = list(MACHINE.finditer(page))
    for i, m in enumerate(starts):
        block = page[m.end():starts[i + 1].start() if i + 1 < len(starts) else m.end() + 6000].split("</table><p", 1)[0]
        if (at := block.rfind("Location:")) >= 0:
            yield slug(m[1], m[2]), block[at + 9:].split("</td>", 1)[0]
        else:
            found = re.findall(r'<td[^>]*class="fooinfo"[^>]*>(.*?)</td>', block.split("</tr>", 1)[0], re.S)
            if len(found) > 2 or (found and "attackdex" not in found[-1]):
                yield slug(m[1], m[2]), found[-1]


def read(folder, game, index):
    """slug -> lugares."""
    result = {}
    for name in PAGES.get(game, []):
        path = folder / f"{name}.shtml.html"
        for key, cell in cells(path.read_text("latin-1")) if path.exists() else ():
            found = result.setdefault(key, [])
            cell = re.sub(r"Crafting Recipe:.*", "", cell, flags=re.S)
            shop = False
            for part in re.split(r"(<b>\s*Shop\s*</b>)", cell):
                if part.startswith("<b>"):
                    shop = True
                    continue
                for place in serebii.places(part, shop):
                    found.extend(one(place, index))
            if game == "sv":
                found.append(("tm_machine", None, None, None, None, ()))
            result[key] = list(dict.fromkeys(found))
    return result


def one(place, index):
    """Os lugares de um pedaço da célula: "Lake of the Moone/Lake of the Sunne", "Freezer Container - Gift from Sage"."""
    name = re.sub(r"^\W+|\W+$", "", place.name) if not place.name.endswith((")", ".")) else place.name
    noted, condition = methods.note(f"{place.note} {name if ' - ' in name else ''}")
    cost = re.search(r"(\d[\d,]*)\s*(B\.?P|coins)", f"{place.note} {name}", re.I)
    cost, coin = (int(cost[1].replace(",", "")), "bp" if "p" in cost[2].lower() else "coins") if cost else (None, None)
    head = name.split(" - ")[0]
    head = OFFICIAL.get(head, head)
    if re.search(r"game arcade|slot game", head, re.I):
        yield ("coins", None, None, condition, cost, ())
        return
    if place.link == "legendsz-a":
        yield ("mission", None, head, condition, cost, ())
        return
    for part in [head] if index.find(head) else re.split(r"\s*/\s*|\s+&\s+", head):
        clean = re.sub(r"\s*(pok[eé]?\s?mart|poke mart|gym leader|gym|shop|department store|dept\.? store|game corner|trainer|\(.*\))\s*$", "", part, flags=re.I)
        # "Shirona in Eterna Forest", "Professor Oak in Pallet Town after...": o lugar vem depois do "in".
        inside = re.search(r"\b(?:in|at|on) ([A-Z][\w.'-]*(?: [A-Z\d][\w.'-]*)*)", part)
        area = index.find(part) or index.find(clean) or index.find(part, True) or (index.find(inside[1]) if inside else None)
        spot = part if area and clean != part else None
        method = coin or ("shop" if place.shop or re.search(r"mart|shop|store", part, re.I) else noted)
        if not method and re.search(r"gym", part, re.I):
            method = "gift"
        if area:
            yield (method or "found", area, spot, condition, cost, ())
        elif phrase := methods.phrase(part):
            yield (phrase, None, None, condition, cost, ())
        elif part in SPOTS:
            yield (method or "found", None, part, condition, cost, ())


def guide(path, index):
    """slug do TM -> áreas citadas na mesma linha do nosso guia (escrito com outras fontes)."""
    found = {}
    if not path.exists():
        return found
    names = sorted(((name, area) for area, name in index.names.items()), key=lambda n: -len(n[0]))
    for line in path.read_text("utf-8").splitlines():
        for m in re.finditer(r"\b(TM|HM|TR)0*(\d+)\b", line):
            for name, area in names:
                short = re.sub(r"\s*\(.*\)| / .*", "", name)
                if re.search(rf"(?<!\w){re.escape(short)}(?!\w)", line):
                    found.setdefault(slug(m[1], m[2]), set()).add(area)
    return found
