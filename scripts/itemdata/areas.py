"""Acha a nossa área (assets/data/areas) de um lugar escrito do jeito da fonte."""
import re

from .names import squash

# Nome da fonte -> começo do nome da nossa área (já sem espaços). A primeira que existir no jogo vale.
ALIASES = {
    "celadonmart": ["celadondeptstore", "celadondepartmentstore", "celadoncity"], "celadondeptstore": ["celadondeptstore", "celadondepartmentstore", "celadoncity"],
    "celadondepartmentstore": ["celadondeptstore", "celadondepartmentstore", "celadoncity"], "celadondiner": ["celadoncity"],
    "goldenroddepartmentstore": ["goldenroddeptstore", "goldenrodcity"], "goldenroddeptstore": ["goldenroddeptstore", "goldenrodcity"],
    "lilycovecitydepartmentstore": ["lilycovedepartmentstore", "lilycovecity"], "lilycovedepartmentstore": ["lilycovedepartmentstore", "lilycovecity"],
    "gamecornerprizeroom": ["gamecorner", "rockethideoutgamecorner", "celadoncity"], "gamecorner": ["gamecorner", "rockethideoutgamecorner", "celadoncity"],
    "bikeshop": ["ceruleancity"], "billshouse": ["route25"], "seacottage": ["route25"], "blueshouse": ["pallettown"], "oakslab": ["pallettown"],
    "copycatshouse": ["saffroncity"], "mrpsychicshouse": ["saffroncity"], "mrfujishouse": ["lavendertown"], "wardenshouse": ["fuchsiacity"],
    "pokemonfanclub": ["vermilioncity"], "museum": ["pewtermuseum", "pewtercity"], "undergroundpathnorthsouth": ["undergroundpathroutes56"],
    "undergroundpathwesteast": ["undergroundpathroutes78"], "undergroundpath2": ["undergroundpathroutes78"], "undergroundpath": ["undergroundpathroutes56", "undergroundpath"],
    "sevaultcanyonentrance": ["canyonentrance"], "threeislepath": ["dunsparcetunnel"], "pokemonleague": ["pokemonleague", "indigoplateau"],
    "indigoplateau": ["indigoplateau", "pokemonleague"], "unknowndungeon": ["ceruleancave", "unknowndungeon"], "ceruleancave": ["ceruleancave", "unknowndungeonceruleancave"],
    "silvercave": ["mtsilver"], "mtsilvercave": ["mtsilver"], "mountsilver": ["mtsilver"], "fastship": ["ssaqua"], "lighthouse": ["glitterlighthouse", "olivinelighthouse"],
    "glitterlighthouse": ["glitterlighthouse", "olivinelighthouse"], "belltower": ["belltower", "tintower"], "tintower": ["tintower", "belltower"],
    "burnedtower": ["burnedtower", "burnttower"], "radiotower": ["goldenrodradiotower", "goldenrodcity"], "dancetheatre": ["dancetheater", "ecruteakdancetheater"],
    "undergroundwarehouse": ["goldenrodunderground"], "goldenrodtunnel": ["goldenrodunderground"], "teamrocketbase": ["teamrockethideout", "rockethideoutmahogany"],
    "teamrockethq": ["teamrockethideout", "rockethideoutmahogany"], "teamrockethideout": ["teamrockethideout", "rockethideout"], "rockethideout": ["rockethideout", "teamrockethideout"],
    "mahoganymart": ["mahoganytown"], "mtmoonsquare": ["mtmoonsquare", "mtmoon"], "kurtshouse": ["azaleatown"], "moomoofarm": ["route39"],
    "evilteamhideout": ["teammagmaaquahideout"], "teamaquahideout": ["aquahideout", "teammagmaaquahideout", "teammagmahideoutteamaquahideout"],
    "teammagmahideout": ["magmahideout", "teammagmaaquahideout", "teammagmahideoutteamaquahideout"], "aquahideout": ["aquahideout", "teammagmaaquahideout"],
    "scorchedslab": ["scorchedslab", "route120"], "battletower": ["battletower", "battlefrontier", "battlepark"], "slateportmarket": ["slateportcity"],
    "seaspiritsden": ["seaspiritsden"], "mirageislands": ["miragespots"], "prettypetalflowershop": ["prettypetalflowershop", "route104"],
    "dynamic": [], "littleroottownmayshouse": ["littleroottown"], "greatmarsh": ["greatmarsh"], "galactichq": ["teamgalactichq", "galactichq"],
    "teamgalactichq": ["teamgalactichq", "galactichq"], "galacticwarehouse": ["galacticwarehouse", "teamgalactichq", "galactichq"], "galacticveilstonebuilding": ["teamgalactichq", "galactichq"],
    "teamgalacticeternabuilding": ["teamgalacticeternabuilding"], "cyclingroad": ["cyclingroad", "route206cyclingroad", "route17cyclingroad", "route17"],
    "route206": ["route206", "cyclingroadroute206"], "route17": ["route17", "cyclingroadroute17"], "sendoffspring": ["sendoffspring", "springpathsendoffspring"], "springpath": ["springpath"],
    "pokemonmansion": ["pokemonmansion", "trophygarden"], "valleywindworks": ["valleywindworks"], "route219": ["route219"], "route220": ["route220", "routes219221"],
    "route221": ["route221", "routes219221"], "route227": ["route227", "routes226227"], "route226": ["route226", "routes226227"], "flowerparadise": ["seabreakpath"],
    "pokestarstudios": ["pokestarstudios"], "whiteforest": ["blackcitywhiteforest"], "blackcity": ["blackcitywhiteforest"], "nimbasa": ["nimbasacity"],
    "battlesubway": ["nimbasacity"], "gearstation": ["nimbasacity"], "pwt": ["pokemonworldtournament", "driftveilcity"], "driftveilmarket": ["driftveilcity"],
    "shoppingmallnine": ["shoppingmallnine", "route9"], "shoppingmall9": ["shoppingmallnine", "route9"], "battlecompany": ["casteliacity"], "victoryroad": ["victoryroad"],
    "battlemaison": ["battlemaison", "battleresort"], "teamflarehq": ["teamflaresecrethq"], "teamflaresecrethq": ["teamflaresecrethq"], "parfumpalace": ["parfumpalace"],
    "pokeballfactory": ["pokeballfactory"], "lysandrelabs": ["lysandrelabs"], "route1hauolioutskirts": ["route1hauolioutskirts", "route1"], "hauolioutskirts": ["route1hauolioutskirts", "route1"],
    "mthokulani": ["mounthokulani"], "mtlanakila": ["mountlanakila"], "melemelesea": ["melemelesea"], "aetherbase": ["aetherhouse", "route16"], "battleroyaldome": ["battleroyaldome", "royalavenue"],
    "aetherfoundation": ["aetherparadise"], "poniaBreakercoast": ["ponibreakercoast"], "pokepelago": ["pokepelago"], "vermillioncity": ["vermilioncity"],
    "hammerlockehills": ["hammerlockehills"], "towerofdarkness": ["towerofdarkness"], "towerofwaters": ["towerofdarkness"], "westlakeaxwell": ["westlakeaxewell"],
    "eastlakeaxwell": ["eastlakeaxewell"], "southlakeaxewell": ["southlakemiloch"], "grandunderground": ["grandunderground"], "underground": ["grandunderground"],
    "ramanaspark": ["ramanaspark"], "naranjaacademy": ["naranjaacademy"], "uvaacademy": ["naranjaacademy"], "academy": ["naranjaacademy"],
    "areazerounderdepths": ["areazerounderdepths"], "lumiosesewers": ["thesewers"], "sewers": ["thesewers"], "lumiosecity": ["lumiosecity"],
    "oldchateau": ["oldchateau"], "mtcoronet": ["mtcoronet"], "eliteFour": ["pokemonleague"], "coastalcavern": ["coastalbiome"], "torchlitlabyrinth": ["torchlitlabyrinth"],
    "obsidianfieldlands": ["obsidianfieldlands"], "crimsonmirelands": ["crimsonmirelands"], "cobaltcoastlands": ["cobaltcoastlands"], "coronethighlands": ["coronethighlands"],
    "alabastericelands": ["alabastericelands"], "templeofsinnoh": ["templeofsinnoh"], "mirageisland": ["mirageisland", "route130"], "nuggetbridge": ["nuggetbridge", "route24"],
    "mtmoon": ["mtmoon"], "digglettscave": ["diglettscave"], "digletttunnel": ["diglettstunnel"], "underwater124": ["route124"], "underwater125": ["route125"],
    "underwater126": ["route126"], "underwater127": ["route127"], "underwater128": ["route128"], "waterlabyrinth": ["waterlabyrinth"], "icefallcave": ["icefallcave"],
    "sevaultcanyon": ["sevaultcanyon"], "trainertower2": ["trainertower"], "kantosafarizone": ["safarizone"], "kantovictoryroad": ["victoryroad"], "saffrongym": ["saffroncity"],
    "route110trickhouse": ["trickhouse"], "slateportcityoceanicmuseum": ["oceanicmuseum"], "mossdeepcityspacecenter": ["mossdeepspacecenter"],
    "rustborocitydevoncorp": ["devoncorporation"], "evergrandecitypokemonleague": ["pokemonleague"], "slateportcitybattletent": ["slateportbattletent"],
    "verdanturftownbattletent": ["verdanturfbattletent"], "fallarbortownbattletent": ["fallarborbattletent"], "pewtercitymuseum": ["pewtermuseum"],
    "saffroncityfightingdojo": ["fightingdojo"], "route104prettypetalflowershop": ["prettypetalflowershop"], "caseliasewers": ["casteliasewers"],
    "frontierfront": ["battlefrontier"], "fallabortown": ["fallarbortown"], "wyndonstadium": ["wyndon"], "mistaltoncave": ["mistraltoncave"],
    "heightscamp": ["fieldlandscamp"], "veilstonegalacticbuilding": ["teamgalactichq", "galactichq"], "eternagalacticbuilding": ["teamgalacticeternabuilding"],
    "teamrocketscastle": ["rainbowrocketcastle"], "safarizonegate": ["safarizone"], "thecliffcave": ["cliffcave"], "shadyhouse": ["shadyhouse", "potown"],
    "burnttower": ["burnttower", "burnedtower"], "magmahideout": ["magmahideout", "teammagmahideoutteamaquahideout"], "lydsandrelabs": ["lysandrelabs"],
    "hokulaniobservatory": ["hokulaniobservatory", "mounthokulani"], "seavaultcanyon": ["sevaultcanyon"], "inletgrotto": ["inlethgrotto"],
    "libertyisland": ["libertygarden"], "undergroundpath56": ["undergroundpathroutes56"], "undergroundpath78": ["undergroundpathroutes78"],
    "southernisland": ["southernisland"], "contesthall": ["lilycovecity"],
}
ALIASES = {k.lower(): [t.lower() for t in v] for k, v in ALIASES.items()}
SETTLEMENT = re.compile(r"(city|town|village|island|department)$")


class AreaIndex:
    """Os nomes das áreas de um jogo, para procurar pelo nome da fonte."""

    def __init__(self, items):
        self.names = {a["id"]: a["name"] for a in items}
        self.keys = {}
        for area in items:
            name = area["name"]
            outside = re.sub(r"\([^)]*\)", "", name)
            options = [name, area["id"], *re.split(r" / ", name)]
            if outside != name and not re.search(r"\(Area|\((west|north|south|east|leste|trecho|lagoa|casa|área)", name):
                options += [outside, *re.findall(r"\(([^)]*)\)", name)]
            elif re.search(r"\((west|south|casa|leste|trecho|lagoa|área)", name):
                options.append(outside)
            for option in options:
                self.keys.setdefault(squash(option), area["id"])
        for key, area in list(self.keys.items()):
            if SETTLEMENT.search(key) and len(SETTLEMENT.sub("", key)) > 4:
                self.keys.setdefault(SETTLEMENT.sub("", key), area)

    def find(self, name, prefix=False):
        """Id da área; com prefix, o começo do nome basta (CeladonGym -> Celadon City)."""
        key = squash(re.sub(r"^(mount|mt)\b", "mt", name.strip(), flags=re.I))
        for option in (key, squash(name), *self._aliases(key, prefix)):
            if option in self.keys:
                return self.keys[option]
        if prefix:
            best = max((k for k in self.keys if starts(key, k)), key=len, default=None)
            if best:
                return self.keys[best]
        return None

    def of_map(self, spot, place):
        """A área de um mapa da decompilação: a do lugar no mapa da região, ou a do prédio quando a temos separada da cidade."""
        by_place, by_spot = place and self.find(place, True), self.find(spot, True)
        if by_place and not SETTLEMENT.search(squash(place)) and not (by_spot and place == "ROUTE_110"):
            return by_place
        return by_spot or by_place

    def _aliases(self, key, prefix):
        if key in ALIASES:
            wanted = ALIASES[key]
        elif prefix:
            best = max((k for k in ALIASES if starts(key, k)), key=len, default=None)
            wanted = ALIASES[best] if best else []
        else:
            return
        for target in wanted:
            yield target
            yield from sorted(k for k in self.keys if starts(k, target))


def starts(text, begin):
    """Se o texto começa por begin sem cortar um número no meio (route1 não é começo de route12)."""
    return len(begin) > 3 and text.startswith(begin) and not (begin[-1].isdigit() and text[len(begin):len(begin) + 1].isdigit())


def readable(spot):
    """Nome do mapa da decompilação em palavras: CeladonMart2F -> Celadon Mart 2F."""
    if not spot.isupper():
        spot = re.sub(r"_\d$", "", spot)
    else:
        spot = "_".join(p if re.fullmatch(r"B?\d+F|SS", p) else p.capitalize() for p in spot.split("_"))
    text = re.sub(r"(?<=[a-z])(?=[A-Z0-9])|(?<=[0-9F])(?=[A-Z][a-z])|(?<=[a-z0-9])(?=B\d)|(?<=[A-Z])(?=[A-Z][a-z])", " ", spot.replace("_", " "))
    return re.sub(r"\s+", " ", text).replace("Pokemon", "Pokémon").replace("Pokecenter", "Pokémon Center").strip()
