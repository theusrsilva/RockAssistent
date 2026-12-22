"""Locais dos itens das Gens 1 a 3 lidos das decompilações da pret (baixadas pelo scripts/fetch-item-pages.py).

Cada função devolve registros (Found): o número do item no jogo (o mesmo do PKHeX), o mapa e o jeito de pegar.
"""
import json
import re
from collections import namedtuple

# spot: nome do mapa no jogo (Route2Gate); place: lugar do mapa da região (ROUTE_2) quando a fonte diz.
Found = namedtuple("Found", "item spot place method cost versions", defaults=(None, ()))

NUMBER = re.compile(r"\$[0-9A-Fa-f]+|\d+")


def number(text):
    return int(text[1:], 16) if text.startswith("$") else int(text)


def lines(path):
    """Linhas do arquivo sem comentário nem espaço nas pontas."""
    for line in path.read_text("utf-8").splitlines():
        line = re.split(r"\s*;|\s+@ ", line, maxsplit=1)[0].strip()
        if line:
            yield line


def by_version(path, names):
    """(linha, versões) seguindo IF DEF(_RED) / .ifdef SAPPHIRE; names liga o símbolo à versão do PokeAPI."""
    stack = []
    for line in lines(path):
        if m := re.match(r"(?:IF|\.ifdef|\.if)\b\s*(.*)", line, re.I):
            found = [names[s] for s in re.findall(r"\w+", m[1]) if s in names]
            stack.append(tuple(found[:1]))
        elif re.match(r"(ELSE|\.else)\b", line, re.I) and stack:
            stack[-1] = tuple(v for v in names.values() if stack[-1] and v not in stack[-1])
        elif re.match(r"(ENDC|\.endif)\b", line, re.I) and stack:
            stack.pop()
        else:
            yield line, next((v for v in reversed(stack) if v), ())


# ---------- Gens 1 e 2 (assembly do Game Boy) ----------

def gb_constants(path):
    """Nome da constante -> número do item."""
    ids, value = {}, 0
    for line in lines(path):
        if line.startswith("const_def"):
            value = 0
        elif m := re.match(r"const_next\s+(\S+)", line):
            value = number(m[1])
        elif re.match(r"const_skip", line):
            value += 1
        elif m := re.match(r"const\s+(\w+)$", line):
            ids.setdefault(m[1], value)
            value += 1
        elif m := re.match(r"add_(tm|hm)\s+(\w+)", line):
            ids[f"{m[1].upper()}_{m[2]}"] = value
            value += 1
    return ids


def gen1(root, versions):
    """versions: símbolo do IF DEF -> versão do PokeAPI ({} no Yellow)."""
    ids = gb_constants(root / "constants/item_constants.asm")

    def found(name, spot, method, cost=None, only=()):
        if name in ids:
            out.append(Found(ids[name], spot, None, method, cost, only))

    out = []
    for path in sorted((root / "data/maps/objects").glob("*.asm")):
        for line in lines(path):
            if m := re.match(r"object_event\s.*,\s*(\w+)$", line):
                if "SPRITE_POKE_BALL" in line or "ITEM" in line.split(",")[-2]:
                    found(m[1], path.stem, "ground")
    spot = None
    for line in lines(root / "data/events/hidden_events.asm"):
        if m := re.match(r"hidden_events_for\s+(\w+)", line):
            spot = m[1]
        elif (m := re.match(r"hidden_event\s.*HiddenItems,\s*(\w+)", line)) and spot != "SAFARI_ZONE_GATE":  # esse não dá para alcançar
            found(m[1], spot, "hidden")
    for path in sorted((root / "scripts").glob("*.asm")):
        text = list(by_version(path, versions))
        for i, (line, only) in enumerate(text):
            if m := re.match(r"ld a, (\w+)$", line):  # ajudantes do Professor Oak
                if any("OaksAideRewardItem" in after for after, _ in text[i + 1:i + 2]):
                    found(m[1], path.stem, "gift", only=only)
            if not re.match(r"call GiveItem$", line):
                continue
            for back, _ in reversed(text[max(0, i - 6):i]):
                if m := re.match(r"lb bc, (\w+), \d+", back):
                    found(m[1], path.stem, "gift", only=only)
                    break
    spot = None
    for line in lines(root / "data/items/marts.asm"):
        if m := re.match(r"(\w+?)(?:Clerk\w*)?Text::", line):
            spot = m[1]
        elif line.startswith("script_mart") and not spot.startswith("Unused"):
            for name in re.findall(r"\w+", line)[1:]:
                found(name, spot, "shop")
    for line in lines(root / "data/items/vending_prices.asm"):
        if m := re.match(r"vend_item (\w+),", line):
            found(m[1], "CeladonMartRoof", "vending")
    prizes = (root / "data/events/prizes.asm").read_text("utf-8")
    names = re.search(r"PrizeMenuTMsEntries:(.*?)\"@\"", prizes, re.S)[1]
    costs = re.search(r"PrizeMenuTMsCost:(.*?)\"@\"", prizes, re.S)[1]
    for name, cost in zip(re.findall(r"db (\w+)", names), re.findall(r"bcd2 (\d+)", costs)):
        found(name, "GameCornerPrizeRoom", "coins", int(cost))
    return out


def gen1_prices(root):
    ids = gb_constants(root / "constants/item_constants.asm")
    values = [int(v) for v in re.findall(r"^\tbcd3 (\d+)", (root / "data/items/prices.asm").read_text("utf-8"), re.M)]
    prices = {i + 1: v for i, v in enumerate(values) if i + 1 < min(ids["HM_CUT"], 0x54)}
    machines = [int(v) for v in re.findall(r"^\tnybble (\d+)", (root / "data/items/tm_prices.asm").read_text("utf-8"), re.M)]
    first = ids["HM_CUT"] + 5
    return prices | {first + i: v * 1000 for i, v in enumerate(machines[:50])}


def gen2(root, versions):
    ids = gb_constants(root / "constants/item_constants.asm")
    places = {}
    for line in lines(root / "data/maps/maps.asm"):
        if m := re.match(r"map (\w+),.*?LANDMARK_(\w+)", line):
            places[m[1]] = m[2]
    trees = [m[1] for line in lines(root / "data/items/fruit_trees.asm") if (m := re.match(r"db (\w+)$", line))]
    marts, name = {}, None
    for line, only in by_version(root / "data/items/marts.asm", versions):
        if m := re.match(r"(Mart\w+):", line):
            name = m[1]
        elif name and (m := re.match(r"db ([A-Z]\w+)$", line)):
            marts.setdefault(name.lower(), []).append((m[1], only))
    tree_ids = [m[1] for line in lines(root / "constants/script_constants.asm") if (m := re.match(r"const (FRUITTREE_\w+)", line))]

    out = []

    def found(name, spot, method, cost=None, only=()):
        if name in ids:
            out.append(Found(ids[name], spot, places.get(spot), method, cost, only))

    simple = {"itemball": "ground", "giveitem": "gift", "verbosegiveitem": "gift", "verbosegiveitemvar": "craft"}
    for path in sorted((root / "maps").glob("*.asm")):
        spot = path.stem
        text = list(by_version(path, versions))
        # Preço em fichas ou pontos: o takecoins que vem logo depois do item.
        costs = {}
        for i, (line, only) in enumerate(text):
            if m := re.match(r"(\w+)\s+(\w+)", line):
                macro, arg = m.groups()
                if macro in simple:
                    after = " ".join(l for l, _ in text[i:i + 4])
                    coins = re.search(r"takecoins (\w+)", after)
                    if coins:
                        value = re.search(rf"DEF {coins[1]}\s+EQU (\d+)", path.read_text("utf-8"))
                        found(arg, spot, "coins", int(value[1]) if value else None, only)
                    else:
                        found(arg, spot, simple[macro], None, only)
                elif macro == "hiddenitem":
                    found(arg, spot, "hidden", None, only)
                elif macro == "fruittree" and arg in tree_ids:
                    found(trees[tree_ids.index(arg)], spot, "tree", None, only)
                elif macro == "pokemart" and (mart := re.search(r"MART_(\w+)$", line)):
                    key = "mart" + mart[1].replace("_", "").lower()
                    for name, mart_only in marts.get(key, []):
                        found(name, spot, "shop", None, mart_only or only)
    out = [f._replace(method="vending") if f.item in (ids["FRESH_WATER"], ids["SODA_POP"], ids["LEMONADE"]) and "6F" in f.spot else f
           for f in out]
    # Lojas com preço próprio e os prêmios da Buena (as duas últimas só existem no Crystal).
    for name, spot, method in (("bargain_shop", "GoldenrodUnderground", "shop"), ("rooftop_sale", "GoldenrodDeptStoreRoof", "shop"),
                               ("buena_prizes", "RadioTower2F", "points")):
        path = root / f"data/items/{name}.asm"
        for line in lines(path) if path.exists() else ():
            if m := re.match(r"dbw? (\w+),\s*(\d+)", line):
                found(m[1], spot, method, int(m[2]))
    return out


def gen2_prices(root):
    values = re.findall(r"^\titem_attribute (\S+),", (root / "data/items/attributes.asm").read_text("utf-8"), re.M)
    return {i + 1: number(v) for i, v in enumerate(values) if v != "$9999"}


# ---------- Gen 3 ----------

def gba_constants(path):
    ids, value = {}, 0
    for line in path.read_text("utf-8").splitlines():
        line = line.split("//")[0].strip()
        if m := re.match(r"#define (ITEM_\w+)\s+(\d+|0x[0-9A-Fa-f]+|ITEM_\w+)$", line):
            ids[m[1]] = ids.get(m[2], None) if m[2].startswith("ITEM") else int(m[2], 0)
        elif re.match(r"enum\b", line):
            value = 0
        elif m := re.match(r"(ITEM_\w+)\s*(?:=\s*(\w+))?,?$", line):
            if m[2]:
                value = ids[m[2]] if m[2] in ids else int(m[2], 0)
            ids[m[1]] = value
            value += 1
    machines = path.with_name("tms_hms.h")  # o Emerald chama o TM pelo golpe (ITEM_TM_REST)
    if machines.exists():
        for kind, body in re.findall(r"#define FOREACH_(TM|HM)\(F\)((?:.*\\\n)*.*)", machines.read_text("utf-8")):
            for i, move in enumerate(re.findall(r"F\((\w+)\)", body)):
                ids[f"ITEM_{kind}_{move}"] = ids[f"ITEM_{kind}{i + 1:02}"]
    return {k: v for k, v in ids.items() if v}


# Frutas sorteadas por gente dos mapas (giveitem com a variável sorteada): primeira e última do sorteio.
RSE_RANDOM_BERRIES = {
    "Route104_PrettyPetalFlowerShop": ("CHERI", "PERSIM"),
    "Route114": ("RAZZ", "PINAP"),
    "LilycoveCity": ("CHERI", "SITRUS"),
    "SootopolisCity": ("FIGY", "NOMEL"),
    "Route123_BerryMastersHouse": ("POMEG", "NOMEL"),
}
# Prêmios que saem do código em C, e não do roteiro do mapa.
RSE_CODE = (
    ("LilycoveCity_DepartmentStore_1F", "lottery", ("PP_UP", "EXP_SHARE", "MAX_REVIVE", "MASTER_BALL")),
)


def gen3(root, versions, berries=True):
    ids = gba_constants(root / "include/constants/items.h")
    names = {v: k for k, v in ids.items()}
    out = []
    sections, maps = {}, {}
    for path in sorted((root / "data/maps").glob("*/map.json")):
        data = json.loads(path.read_text("utf-8"))
        maps[path.parent.name] = data
        sections[path.parent.name] = data["region_map_section"].removeprefix("MAPSEC_")

    def found(name, spot, method, cost=None, only=()):
        if ids.get(name):
            out.append(Found(ids[name], spot, sections.get(spot), method, cost, only))

    # Bolas de item no chão: o roteiro da bola diz o item.
    balls = {}
    scripts = [p for p in (root / "data/item_ball_scripts.inc", root / "data/scripts/item_ball_scripts.inc") if p.exists()]
    for path in [*scripts, *sorted((root / "data/maps").glob("*/scripts.inc"))]:
        label = None
        for line, only in by_version(path, versions):
            if m := re.match(r"(\w+)::?$", line):
                label = m[1]
            elif m := re.match(r"finditem (ITEM_\w+)", line):
                balls.setdefault(label, []).append((m[1], only))
    planted = {}
    for path in (root / "data/scripts/new_game.inc",):
        if berries and path.exists():
            for line in lines(path):
                if m := re.match(r"setberrytree (\w+),\s*ITEM_TO_BERRY\((ITEM_\w+)\)", line):
                    planted[m[1]] = m[2]
    trees = set()
    for spot, data in maps.items():
        for event in data.get("bg_events") or []:
            if event.get("item"):
                found(event["item"], spot, "hidden")
        for event in data.get("object_events") or []:
            for name, only in balls.get(event.get("script"), []):
                found(name, spot, "ground", None, only)
            tree = str(event.get("trainer_sight_or_berry_tree_id"))
            if "BERRY_TREE" in str(event.get("graphics_id")) and tree in planted:
                found(planted[tree], spot, "berry_tree")
                trees.add(tree)

    for path in sorted((root / "data/maps").glob("*/scripts.inc")):
        spot = path.parent.name
        text = list(by_version(path, versions))
        whole = "\n".join(line for line, _ in text)
        gives_variable = re.search(r"^(giveitem|additem) VAR_", whole, re.M)
        label = None
        shops = set(re.findall(r"pokemart (\w+)", whole))
        for i, (line, only) in enumerate(text):
            if m := re.match(r"(\w+)::?$", line):
                label = m[1]
            elif (m := re.match(r"\.2byte (ITEM_\w+)", line)) and label in shops:
                found(m[1], spot, "shop", None, only)
            elif m := re.match(r"(?:giveitem|giveitem_msg|msgreceiveditem|additem)\b.*?\b(ITEM_\w+)", line):
                if m[1] == "ITEM_RED_OR_BLUE_ORB":
                    for name, version in (("ITEM_RED_ORB", "ruby"), ("ITEM_BLUE_ORB", "sapphire")):
                        found(name, spot, "gift", None, (version,))
                found(m[1], spot, "coins" if "GameCorner" in spot and "_TM" in m[1] else "gift", None, only)
            elif gives_variable or "ExchangeService" in spot or "GameCorner" in spot or "CozmosHouse" in spot:
                m = re.match(r"setvar (VAR_\w+), (ITEM_\w+)$", line)
                if m and not (berries and "Rooftop" in spot):
                    method, cost = exchange(spot, " ".join(l for l, _ in text[i - 3:i + 5]))
                    if method:
                        found(m[2], spot, method, cost, only)
        if "Rooftop" in spot or spot.endswith("DepartmentStore_Roof"):
            for name in ("ITEM_FRESH_WATER", "ITEM_SODA_POP", "ITEM_LEMONADE"):
                found(name, spot, "vending")
    # Casa do jogador e o TM que muda de lugar ficam em roteiros comuns.
    for name, spot in (("players_house", "LittlerootTown"), ("secret_power_tm", "Route111")):
        path = root / f"data/scripts/{name}.inc"
        if path.exists():
            for line in lines(path):
                if m := re.match(r"giveitem (ITEM_\w+)", line):
                    found(m[1], spot, "gift")
    if berries:
        for spot, (first, last) in RSE_RANDOM_BERRIES.items():
            for value in range(ids[f"ITEM_{first}_BERRY"], ids[f"ITEM_{last}_BERRY"] + 1):
                found(names[value], spot, "gift_random")
        for spot, method, prizes in RSE_CODE:
            for name in prizes:
                found(f"ITEM_{name}", spot, method)
    # O mesmo presente aparece em mais de um caminho do roteiro: vale um por mapa.
    seen, unique = set(), []
    for f in out:
        if f.method not in ("ground", "hidden", "berry_tree"):
            if f in seen:
                continue
            seen.add(f)
        unique.append(f)
    return unique


def exchange(spot, around):
    """Moeda e preço de um item entregue por variável (fichas, BP, cinza, pó de fruta, cacos)."""
    cost = re.search(r"setvar VAR_\w+, (\d{2,5})\b", around)
    cost = int(cost[1]) if cost else None
    if "GameCorner" in spot:
        return ("coins", cost)
    if "ExchangeService" in spot:
        price = re.search(r"setvar VAR_0x8008, (\d+)", around)
        return ("bp", int(price[1]) if price else None)
    if "GlassWorkshop" in spot:
        return ("ash", None)
    if spot in ("SlateportCity", "CeruleanCity_House5"):
        return ("berry_powder", cost)
    if "TreasureHunter" in spot:
        return ("shards", None)
    if "CozmosHouse" in spot or "StevensRoom" in spot:
        return (None, None)
    return ("gift", None)


def gen3_prices(root):
    ids = gba_constants(root / "include/constants/items.h")
    prices = {}
    table = root / "src/data/items.json"
    if table.exists():
        for item in json.loads(table.read_text("utf-8"))["items"]:
            if ids.get(item["itemId"]):
                prices[ids[item["itemId"]]] = int(item["price"])
        return prices
    for path in (root / "src/data/items.h", root / "src/data/items_en.h"):
        if path.exists():
            current = None
            for line in path.read_text("utf-8").splitlines():
                if m := re.search(r"\.itemId = (ITEM_\w+)", line) or re.match(r"\s*\[(ITEM_\w+)\] =", line):
                    current = ids.get(m[1])
                elif (m := re.search(r"\.price = (\d+)", line)) and current:
                    prices[current] = int(m[1])
    return prices


# Itens da habilidade Pickup (sPickupItems e sRarePickupItems em src/battle_script_commands.c ou src/data/pokemon da pret), pelo nome.
PICKUP = {
    "rs": ("super-potion", "full-heal", "ultra-ball", "rare-candy", "full-restore", "revive", "nugget", "protein", "pp-up", "kings-rock"),
    "e": ("potion", "antidote", "super-potion", "great-ball", "repel", "escape-rope", "x-attack", "full-heal", "ultra-ball", "hyper-potion",
          "rare-candy", "protein", "revive", "hp-up", "full-restore", "max-revive", "pp-up", "max-elixir", "nugget", "kings-rock", "ether",
          "white-herb", "tm44", "elixir", "tm01", "leftovers", "tm26"),
    "frlg": ("oran-berry", "cheri-berry", "chesto-berry", "pecha-berry", "rawst-berry", "aspear-berry", "persim-berry", "tm10", "pp-up",
             "rare-candy", "nugget", "spelon-berry", "pamtre-berry", "watmel-berry", "durin-berry", "belue-berry"),
}
