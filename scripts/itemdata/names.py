"""Liga o item do PKHeX ao do PokeAPI e à página da Serebii, e escolhe a categoria da Itemdex."""
import csv
import re
import unicodedata

# Nomes antigos (Gens 1 a 5, com o limite de letras da época) -> nome de hoje.
OLD_NAMES = {
    "parlyz heal": "paralyze heal", "elixer": "elixir", "max elixer": "max elixir", "x defend": "x defense", "x special": "x-sp-atk",
    "blu apricorn": "blue apricorn", "ylw apricorn": "yellow apricorn", "grn apricorn": "green apricorn", "wht apricorn": "white apricorn",
    "blk apricorn": "black apricorn", "pnk apricorn": "pink apricorn", "oak's parcel": "parcel--kanto", "parcel": "parcel--sinnoh",
    "exp. all": "exp. share", "itemfinder": "dowsing machine", "dowsing mchn": "dowsing machine", "colress mchn": "colress machine",
    "lunar wing": "lunar-wing", "silver feather": "silver-wing", "rainbow feather": "rainbow-wing", "lunar feather": "lunar-wing",
}
SUFFIX = re.compile(r"\s*(?:\((?!~)[^)]*\)|\[[^\]]*\])\s*$")
MACHINE = re.compile(r"^(TM|HM|TR)0*(\d+)$")

CATEGORIES = ("balls", "medicine", "berries", "held", "evolution", "battle", "machines", "mega_stones", "z_crystals", "treasure",
              "materials", "mail", "exploration", "ingredients", "key", "other")

POKEAPI_CATEGORY = {
    "standard-balls": "balls", "special-balls": "balls", "apricorn-balls": "balls",
    "healing": "medicine", "status-cures": "medicine", "revival": "medicine", "pp-recovery": "medicine", "vitamins": "medicine",
    "medicine": "berries", "picky-healing": "berries", "type-protection": "berries", "in-a-pinch": "berries", "effort-drop": "berries",
    "baking-only": "berries", "other": "berries", "held-items": "held", "choice": "held", "effort-training": "held", "training": "held",
    "bad-held-items": "held", "plates": "held", "species-specific": "held", "type-enhancement": "held", "jewels": "held", "scarves": "held",
    "memories": "held", "evolution": "evolution", "stat-boosts": "battle", "flutes": "battle", "miracle-shooter": "battle",
    "all-machines": "machines", "mega-stones": "mega_stones", "z-crystals": "z_crystals", "loot": "treasure", "collectibles": "treasure",
    "species-candies": "materials", "tm-materials": "materials", "all-mail": "mail", "spelunking": "exploration", "mulch": "exploration",
    "apricorn-box": "exploration", "dex-completion": "exploration", "curry-ingredients": "ingredients", "sandwich-ingredients": "ingredients",
    "picnic": "other", "event-items": "key", "gameplay": "key", "plot-advancement": "key", "unused": "other", "nature-mints": "medicine",
    "dynamax-crystals": "key", "data-cards": "key", "tera-shard": "materials", "catching-bonus": "materials",
}
POUCH_CATEGORY = {
    "Balls": "balls", "Medicine": "medicine", "Berries": "berries", "TMHMs": "machines", "KeyItems": "key", "MailItems": "mail",
    "BattleItems": "battle", "MegaStones": "mega_stones", "ZCrystals": "z_crystals", "Treasure": "treasure", "Ingredients": "ingredients",
    "Candy": "materials",  # com número no PokeAPI (Exp. Candy, vitaminas) vale a categoria de lá
}


def squash(text):
    text = text.replace("♀", " f").replace("♂", " m").replace("α", "alpha").replace("Ω", "omega")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", text)


def slugify(text):
    text = unicodedata.normalize("NFKD", text.replace("'", "").replace("’", "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


class PokeApi:
    """Os itens do PokeAPI (CSVs que o build-dex.py baixa)."""

    def __init__(self, folder):
        def rows(name):
            with open(folder / f"{name}.csv", encoding="utf-8", newline="") as file:
                return list(csv.DictReader(file))

        categories = {r["id"]: r["identifier"] for r in rows("item_categories")}
        self.items = {int(r["id"]): (r["identifier"], categories[r["category_id"]]) for r in rows("items")}
        self.names = {int(r["item_id"]): r["name"] for r in rows("item_names") if r["local_language_id"] == "9"}
        self.by_name = {}
        # Com nome repetido (ball do Arceus, cristal Z de segurar...), vale o identificador mais simples.
        for number, (identifier, _) in sorted(self.items.items(), key=lambda i: ("--" in i[1][0], i[0])):
            for key in (squash(identifier), squash(self.names.get(number, ""))):
                if key:
                    self.by_name.setdefault(key, number)
        self.by_identifier = {identifier: number for number, (identifier, _) in self.items.items()}


def clean(name):
    """Nome de mostrar: sem as marcas do PKHeX ((HG/SS), [Z], *, (1)) e com "Recipe" nas receitas do Arceus."""
    if name.startswith("★"):
        return "Dynamax Crystal"
    if name.endswith("(~)"):
        return name.removesuffix("(~)").strip() + " Recipe"
    while SUFFIX.search(name):
        name = SUFFIX.sub("", name)
    return name.rstrip("*").strip()


def identify(name, pokeapi):
    """(slug, id no PokeAPI ou None) de um nome já limpo."""
    if m := MACHINE.match(name):
        slug = f"{m[1].lower()}{int(m[2]):02}"
        return slug, pokeapi.by_identifier.get(slug)
    for candidate in (OLD_NAMES.get(name.lower()), name):
        if candidate is None:
            continue
        number = pokeapi.by_identifier.get(candidate) or pokeapi.by_name.get(squash(candidate))
        if number:
            return pokeapi.items[number][0].split("--")[0], number
    return slugify(name), None


# Itens que o PokeAPI não tem e o bolso do PKHeX não separa (Gen 2, Arceus, Scarlet/Violet, Z-A): pelo nome.
BY_SLUG = (
    (r"(tm|hm|tr)\d+", "machines"), (r".*mail", "mail"), (r".*berry|berry-juice", "berries"), (r".*-recipe|dynamax-crystal|slowpoke-tail", "key"),
    (r"pink-bow|polkadot-bow", "held"), (r"normal-box|gorgeous-box|brick-piece", "treasure"), (r"(fine-|superb-)?remedy|jubilife-muffin|vivichoke", "medicine"),
    (r"(survival|warding|tempting)-charm-\w", "exploration"), (r"berserk-gene|aux-.*|choice-dumpling|swap-snack|twice-spiced-radish", "battle"),
    (r"smoke-bomb|scatter-bang|sticky-glob|stealth-spray|.*-cake|pokeshi-doll|spoiled-apricorn|ball-of-mud", "exploration"),
    (r"grit-.*|seed-of-mastery", "medicine"),
    (r"apricorn|caster-fern|(black-|sky-)?tumblestone|dazzling-honey|hearty-grains|plump-beans|springy-mushroom|crunchy-salt|wood|kings-leaf"
     r"|bugwort|iron-chunk|pop-pod|sootfoot-root|medicinal-leek|pep-up-plant|swordcap|iron-barktongue|doppel-bonnets|direshroom|sand-radish"
     r"|candy-truffle|cake-lure-base|mega-shard|colorful-screw|stellar-tera-shard", "materials"),
)


def category(slug, number, pouch, pokeapi):
    for pattern, found in BY_SLUG:
        if re.fullmatch(pattern, slug):
            return found
    if pouch in ("KeyItems", "Balls", "MailItems", "MegaStones", "ZCrystals"):
        return POUCH_CATEGORY[pouch]
    if number and (found := POKEAPI_CATEGORY.get(pokeapi.items[number][1])):
        return found
    return POUCH_CATEGORY.get(pouch, "other")


def species(folder):
    """Nome da espécie (sem espaços) -> número."""
    with open(folder / "pokemon_species.csv", encoding="utf-8", newline="") as file:
        return {squash(r["identifier"]): int(r["id"]) for r in csv.DictReader(file)}
