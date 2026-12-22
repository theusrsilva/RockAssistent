#!/usr/bin/env python3
"""Gera assets/competitive/showdown.json: os dados da aba Competitivo da Pokédex (D48).

Fonte: smogon/pokemon-showdown (licença MIT, com crédito em THIRD-PARTY-NOTICES.md), num commit fixo. Baixa os
arquivos .ts de dados para ~/.cache/traderock/showdown/<COMMIT>/ (reusa o que já estiver lá) e lê só os campos simples
deles como texto: nada do que é baixado é executado. O arquivo gerado vai para o git, então o app e o CI não baixam nada.

Conteúdo:
- champions: espécies, golpes, itens e habilidades que o Pokémon Champions tem, com os números de lá;
- formes: nome de cada forma no Showdown -> pokemon do PokeAPI (o mesmo id da Pokédex), com a pedra da Mega;
- moves, items, abilities: nome e efeito curto (em inglês), com o texto das gerações antigas quando muda.

Só usa a biblioteca padrão. Uso: scripts/build-competitive.py [--check]  (--check: só confere se o arquivo está em dia)
"""
import argparse
import csv
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

COMMIT = "8d01c971dc3896917e331e34fa43fe266fc71f93"  # smogon/pokemon-showdown, 2026-12-21
URL = "https://raw.githubusercontent.com/smogon/pokemon-showdown/{commit}/data/{name}.ts"
POKEAPI_COMMIT = "6ea97b5641faa12e090866e8144ae8f57764fc64"  # o mesmo do build-dex.py
POKEAPI_URL = "https://raw.githubusercontent.com/PokeAPI/pokeapi/{commit}/data/v2/csv/{name}.csv"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "competitive" / "showdown.json"
CACHE = Path.home() / ".cache" / "traderock"

FILES = (
    "pokedex", "moves", "items", "abilities", "formats-data",
    "text/moves", "text/items", "text/abilities",
    "mods/champions/formats-data", "mods/champions/learnsets", "mods/champions/moves",
    "mods/champions/items", "mods/champions/abilities",
)
USELESS = re.compile(r"(\(Gen 2\) )?(Teaches certain|A Poke Ball|A special Poke|Can be revived|Can revive|Cannot be eaten|Evolves )")
STATS = ("hp", "atk", "def", "spa", "spd", "spe")
COSMETIC_BASE = 100_000  # DexService.CosmeticFormBase

# Formas em que o nome do Showdown e o do PokeAPI não batem só tirando os hífens.
ALIASES = {
    "indeedeef": "indeedee-female", "basculegionf": "basculegion-female", "oinkolognef": "oinkologne-female",
    "meowsticf": "meowstic-female",
    "meowsticmmega": "meowstic-male-mega", "meowsticfmega": "meowstic-female-mega",
    "darmanitangalar": "darmanitan-galar-standard", "darmanitangalarzen": "darmanitan-galar-zen",
    "necrozmaduskmane": "necrozma-dusk", "necrozmadawnwings": "necrozma-dawn",
    "zygarde10": "zygarde-10-power-construct", "greninjabond": "greninja-battle-bond",
    "ogerponwellspring": "ogerpon-wellspring-mask", "ogerponhearthflame": "ogerpon-hearthflame-mask",
    "ogerponcornerstone": "ogerpon-cornerstone-mask",
    "taurospaldeacombat": "tauros-paldea-combat-breed", "taurospaldeablaze": "tauros-paldea-blaze-breed",
    "taurospaldeaaqua": "tauros-paldea-aqua-breed",
    "rockruffdusk": "rockruff-own-tempo",
    "miniormeteor": "minior-red-meteor", "minior": "minior-red",
    "maushold": "maushold-family-of-three", "mausholdfour": "maushold-family-of-four",
    **{f"pikachu{c}": f"pikachu-{c}-cap" for c in ("original", "hoenn", "sinnoh", "unova", "kalos", "alola", "partner", "world")},
    **{f"squawkabilly{c}": f"squawkabilly-{c}-plumage" for c in ("blue", "yellow", "white")},
}


def download(url: str, path: Path) -> str:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=60) as r:
            data = r.read()
        tmp = path.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(path)
    return path.read_text(encoding="utf-8")


def slug(name: str) -> str:
    """O id do Showdown: só letras e números, em minúsculas."""
    return re.sub(r"[^a-z0-9]", "", name.lower())


def value(text: str):
    """Literal simples do TS: texto, número, true/false/null, listas e objetos curtos. O resto (funções...) vira None."""
    text = text.strip()
    if text.startswith("'") and text.endswith("'"):
        return text[1:-1].replace("\\'", "'")
    quoted = re.sub(r"([{,]\s*)([A-Za-z_]\w*|\d+)\s*:", r'\1"\2":', text)
    quoted = re.sub(r",(\s*[}\]])", r"\1", quoted)
    try:
        return json.loads(quoted)
    except ValueError:
        return None


def entries(source: str) -> dict[str, dict]:
    """As entradas de uma tabela de dados: um tab = id da entrada, dois = campo. Campo com bloco vira um dicionário raso."""
    result: dict[str, dict] = {}
    entry = block = None
    for line in source.splitlines():
        if m := re.fullmatch(r"\t([a-z0-9]+|\"[a-z0-9]+\"): \{", line):
            entry = result[m[1].strip('"')] = {}
            block = None
        elif m := re.fullmatch(r"\t([a-z0-9]+): \{(.+)\},", line):
            result[m[1]] = value("{" + m[2] + "}") or {}
            entry = None
        elif entry is None:
            continue
        elif m := re.fullmatch(r"\t\t(\w+): \{", line):
            block = entry[m[1]] = {}
        elif line == "\t\t},":
            block = None
        elif m := re.fullmatch(r"\t\t(\w+): (.+?),(?:\s*//.*)?", line):
            block = None
            entry[m[1]] = value(m[2])
        elif block is not None and (m := re.fullmatch(r"\t\t\t(\w+): (.+?),(?:\s*//.*)?", line)):
            block[m[1]] = value(m[2])
    return result


def patched(base: dict[str, dict], mod: dict[str, dict]) -> dict[str, dict]:
    """A tabela do mod sobre a base, como o Showdown junta: com "inherit" completa a entrada, sem ele substitui."""
    out = dict(base)
    for key, entry in mod.items():
        out[key] = {**base.get(key, {}), **entry} if entry.get("inherit") else entry
    return out


def exists(entry: dict) -> bool:
    return not entry.get("isNonstandard")


def text_of(entry: dict) -> list:
    """[efeito] ou [efeito, {geração: efeito}]: a chave N vale para os jogos até a geração N ("c" = Champions)."""
    base = entry.get("shortDesc") or entry.get("desc") or ""
    old = {k[3:]: v["shortDesc"] for k, v in entry.items() if re.fullmatch(r"gen\d", k) and isinstance(v, dict) and v.get("shortDesc")}
    if isinstance(champions := entry.get("champions"), dict) and champions.get("shortDesc"):
        old["c"] = champions["shortDesc"]
    return [base, dict(sorted(old.items()))] if old else [base]


def pokemon_ids(csvs: dict[str, str]) -> dict[str, int]:
    """Id do Showdown -> pokemon do PokeAPI (as formas só cosméticas, como na Pokédex: 100000 + o id da forma)."""
    ids: dict[str, int] = {}
    species = {r["id"]: r["identifier"] for r in csv.DictReader(io.StringIO(csvs["pokemon_species"]))}
    for r in csv.DictReader(io.StringIO(csvs["pokemon_forms"])):
        ids.setdefault(slug(r["identifier"]), COSMETIC_BASE + int(r["id"]))
    for r in csv.DictReader(io.StringIO(csvs["pokemon"])):
        ids[slug(r["identifier"])] = int(r["id"])
        if r["is_default"] == "1":
            ids[slug(species[r["species_id"]])] = int(r["id"])
    for ours, theirs in ALIASES.items():
        if slug(theirs) in ids:
            ids[ours] = ids[slug(theirs)]
    return ids


def build(ts: dict[str, str], csvs: dict[str, str]) -> tuple[dict, list[str]]:
    tables = {name: entries(text) for name, text in ts.items()}
    dex = {k: v for k, v in tables["pokedex"].items() if (v.get("num") or 0) > 0}
    moves = {k: v for k, v in tables["moves"].items()
             if (v.get("num") or 0) > 0 and not v.get("isZ") and not v.get("isMax")
             and not re.fullmatch(r"hiddenpower.+", k)}
    # Bola, fóssil, TR e pedra de evolução dá para segurar, mas não fazem nada na batalha.
    items = {k: v for k, v in tables["items"].items()
             if ((v.get("num") or 0) > 0 or v.get("gen") == 2)
             and not USELESS.match(text_of(tables["text/items"].get(k, {}))[0])}
    abilities = {k: v for k, v in tables["abilities"].items() if (v.get("num") or 0) > 0}
    ids = pokemon_ids(csvs)
    warnings = []
    # O número que vale é o do PokeAPI (o dos jogos): o Showdown repete o 284 em três habilidades "of Ruin".
    for table, name in ((abilities, "abilities"), (moves, "moves")):
        numbers = {slug(r["identifier"]): int(r["id"]) for r in csv.DictReader(io.StringIO(csvs[name])) if int(r["id"]) < 10_000}
        for key in list(table):
            if key not in numbers:
                warnings.append(f"{name}: {key} não está no PokeAPI")
            elif numbers[key] != table[key]["num"]:
                warnings.append(f"{name}: {key} é {numbers[key]}, não {table[key]['num']}")
                table[key] = {**table[key], "num": numbers[key]}

    formes = []
    for key, s in dex.items():
        if key not in ids:
            if not re.search(r"Gmax|Totem|Tera$", s.get("forme") or ""):
                warnings.append(f"forma sem par no PokeAPI: {key}")
            continue
        row = {"id": key, "name": s["name"], "num": s["num"], "pokemon": ids[key]}
        if s.get("baseSpecies"):
            row["base"] = slug(s["baseSpecies"])
        if s.get("requiredItem") or s.get("requiredItems"):
            row["items"] = [slug(i) for i in s.get("requiredItems") or [s["requiredItem"]]]
        battle_only = s.get("battleOnly")
        if s.get("isMega") or re.match(r"(?:[MF]-)?Mega\b", s.get("forme") or ""):
            row["mega"] = True
        if s.get("forme") == "Primal":
            row["mega"] = True
        if battle_only:
            row["battleOnly"] = [slug(b) for b in (battle_only if isinstance(battle_only, list) else [battle_only])]
        formes.append(row)

    champ = {
        "species": patched(tables["formats-data"], tables["mods/champions/formats-data"]),
        "moves": patched(moves, tables["mods/champions/moves"]),
        "items": patched(items, tables["mods/champions/items"]),
        "abilities": patched(abilities, tables["mods/champions/abilities"]),
    }
    learnsets = tables["mods/champions/learnsets"]

    def learned(key: str) -> set[str]:
        """Os golpes da forma: os dela e, quando ela muda a partir de outra (Rotom), também os da outra."""
        s = dex[key]
        if (only := s.get("battleOnly")) and key not in learnsets:
            return learned(slug(only if isinstance(only, str) else only[0]))
        own = learnsets.get(key, {}).get("learnset")
        parent = s.get("changesFrom") or s.get("baseSpecies")
        if own is None:
            return learned(slug(parent)) if parent and slug(parent) != key else set()
        return set(own) | (learned(slug(s["changesFrom"])) if s.get("changesFrom") and s["baseSpecies"] != "Kyurem" else set())

    known_moves = {k: v for k, v in champ["moves"].items() if k in moves and exists(v)}
    species = []
    for key, s in dex.items():
        if key not in ids or not exists(champ["species"].get(key, {"isNonstandard": "Past"})):
            continue
        row = {"id": key, "pokemon": ids[key], "types": [t.lower() for t in s["types"]], "stats": [s["baseStats"][k] for k in STATS]}
        row["abilities"] = {slot: abilities[slug(a)]["num"] for slot, a in s["abilities"].items() if slug(a) in abilities}
        if s.get("gender"):
            row["gender"] = s["gender"]
        row["moves"] = sorted(moves[m]["num"] for m in learned(key) if m in known_moves)
        if not row["moves"]:
            warnings.append(f"sem golpes no Champions: {key}")
        species.append(row)

    data = {
        "source": f"https://github.com/smogon/pokemon-showdown/tree/{COMMIT}/data",
        "license": "MIT, Copyright (c) 2011-2026 Guangcong Luo and other contributors",
        "champions": {
            "species": species,
            # número: [tipo, categoria, força, precisão (null = não erra), PP, prioridade]
            "moves": {str(v["num"]): [v["type"].lower(), v["category"].lower(), v.get("basePower") or None,
                                      None if v.get("accuracy") is True else v.get("accuracy"), champions_pp(v), v.get("priority") or 0]
                      for k, v in sorted(known_moves.items(), key=lambda x: x[1]["num"])},
            "items": sorted(k for k, v in champ["items"].items() if k in items and exists(v)),
        },
        "formes": formes,
        "moves": {str(v["num"]): [v["name"], *text_of(tables["text/moves"].get(k, {}))]
                  for k, v in sorted(moves.items(), key=lambda x: x[1]["num"])},
        "items": {k: [v["name"], *text_of(tables["text/items"].get(k, {}))] for k, v in sorted(items.items())},
        "abilities": {str(v["num"]): [v["name"], *text_of(tables["text/abilities"].get(k, {}))]
                      for k, v in sorted(abilities.items(), key=lambda x: x[1]["num"])},
    }
    return data, warnings


def champions_pp(move: dict) -> int:
    """PP no Champions: o do golpe (no máximo 20), sempre com o aumento fixo de lá (mods/champions/scripts.ts)."""
    pp = min(move["pp"], 20)
    return pp if move.get("noPPBoosts") else (pp // 5 + 1) * 4


def render(data: dict) -> str:
    """Uma linha por registro: o diff de uma atualização fica legível."""
    def lines(rows, indent):
        return ",\n".join(f"{indent}{r}" for r in rows)

    def dump(v):
        return json.dumps(v, ensure_ascii=False, separators=(",", ":"))

    def table(d, indent):
        return "{\n" + lines((f"{dump(k)}:{dump(v)}" for k, v in d.items()), indent) + "\n" + indent[:-1] + "}"

    c = data["champions"]
    return "\n".join([
        "{",
        f' "source": {dump(data["source"])},',
        f' "license": {dump(data["license"])},',
        ' "champions": {',
        '  "species": [\n' + lines(map(dump, c["species"]), "   ") + "\n  ],",
        f'  "moves": {table(c["moves"], "   ")},',
        f'  "items": {dump(c["items"])}',
        " },",
        ' "formes": [\n' + lines(map(dump, data["formes"]), "  ") + "\n ],",
        f' "moves": {table(data["moves"], "  ")},',
        f' "items": {table(data["items"], "  ")},',
        f' "abilities": {table(data["abilities"], "  ")}',
        "}",
        "",
    ])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    ts = {n: download(URL.format(commit=COMMIT, name=n), CACHE / "showdown" / COMMIT / f"{n}.ts") for n in FILES}
    csvs = {n: download(POKEAPI_URL.format(commit=POKEAPI_COMMIT, name=n), CACHE / "pokeapi" / POKEAPI_COMMIT / f"{n}.csv")
            for n in ("pokemon", "pokemon_species", "pokemon_forms", "abilities", "moves")}
    data, warnings = build(ts, csvs)
    for w in warnings:
        print("aviso:", w, file=sys.stderr)
    text = render(data)
    json.loads(text)
    if args.check:
        same = OUT.exists() and OUT.read_text(encoding="utf-8") == text
        print("em dia" if same else "desatualizado: rode scripts/build-competitive.py")
        return 0 if same else 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    c = data["champions"]
    print(f"{OUT.relative_to(ROOT)}: Champions com {len(c['species'])} formas, {len(c['moves'])} golpes e {len(c['items'])} itens; "
          f"{len(data['formes'])} formas, {len(data['moves'])} golpes, {len(data['items'])} itens e {len(data['abilities'])} habilidades")
    return 0


if __name__ == "__main__":
    sys.exit(main())
