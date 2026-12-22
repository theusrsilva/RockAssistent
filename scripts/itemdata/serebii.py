"""Lê as páginas de item da Serebii guardadas no cache: nome, preço e os lugares de cada jogo.

Só os fatos saem daqui (lugar, jeito de pegar, preço); os textos da página não são guardados.
"""
import html
import re
from collections import namedtuple

# section: cabeçalho em negrito que vale para o lugar (Kanto, Shop, Isle of Armor...); note: a nota da página, só para
# descobrir o jeito de pegar. shop: veio da tabela de compras. link: a pasta do link (pokearth, pokedex-sv...) ou "".
Place = namedtuple("Place", "name note section shop link")
# pickup: jogos em que a habilidade Pickup acha o item.
Page = namedtuple("Page", "name buy sell places events attainable pickup")

NAME = re.compile(r"<title>\s*Serebii\.net ItemDex\s*-\s*(.*?)</title>", re.S)

VERSIONS = {
    "red": "rb red", "blue": "rb blue", "yellow": "y yellow", "gold": "gs gold", "silver": "gs silver", "crystal": "c crystal",
    "ruby": "rs ruby", "sapphire": "rs sapphire", "emerald": "e emerald", "firered": "frlg firered", "green": "frlg leafgreen", "leafgreen": "frlg leafgreen",
    "diamond": "dp diamond", "pearl": "dp pearl", "platinum": "pt platinum", "heartgold": "hgss heartgold",
    "soulsilver": "hgss soulsilver", "pokewalker": "hgss *walker", "black": "bw black", "white": "bw white", "black2": "b2w2 black-2",
    "white2": "b2w2 white-2", "x": "xy x", "y": "xy y", "omegaruby": "oras omega-ruby", "alphasapphire": "oras alpha-sapphire",
    "sun": "sm sun", "moon": "sm moon", "ultrasun": "usum ultra-sun", "ultramoon": "usum ultra-moon",
    "letsgopikachu": "lgpe lets-go-pikachu", "letsgoeevee": "lgpe lets-go-eevee", "sword": "swsh sword", "shield": "swsh shield",
    "brilliantdiamond": "bdsp brilliant-diamond", "shiningpearl": "bdsp shining-pearl", "legendsarceus": "pla legends-arceus",
    "scarlet": "sv scarlet", "violet": "sv violet", "legendsza": "za legends-za",
}


def plain(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text))).strip()


def squash(text):
    """Só letras e números, minúsculos e sem acento."""
    import unicodedata
    text = unicodedata.normalize("NFKD", html.unescape(text)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", text.lower())


def table(page, title):
    """As linhas <tr> da tabela com esse título."""
    # O título pode ter um link no meio ("<a><b>PickUp</b></a> Details").
    for m in re.finditer(r'class="fooevo"[^>]*>(.*?)</td>', page, re.S):
        if plain(m[1]).lower() == title.lower():
            return re.split(r"<tr[^>]*>", page[m.end():].split("</table>", 1)[0])[1:]
    return []


def cells(row):
    return re.findall(r"<td([^>]*)>(.*?)</td>", row, re.S)


MISSION = re.compile(r"(side|main) mission \d+", re.I)


def places(cell, shop):
    """Os lugares de uma célula, com a nota em itálico (ou entre parênteses) que vem depois de cada um."""
    found, section = [], None
    cell = re.sub(r"<br\s*/?>", ",", cell)
    for m in re.finditer(r"<b>(.*?)</b>|<i>(.*?)</i>|<a ([^>]*)>(.*?)</a>|\(([^()<]*(?:<[^>]*>[^()<]*)*)\)|([^<(]+)|<[^>]*>|[<(]", cell, re.S):
        bold, italic, target, link, brackets, text = m.groups()
        if bold is not None:
            section = plain(bold).strip(" :") or None
        elif link is not None:
            if plain(link):
                folder = re.search(r'href="/?([\w-]+)', target)
                if found and MISSION.fullmatch(found[-1][0]):
                    link = f"{found.pop()[0]}: {link}"  # "Side Mission 68: <a>nome</a>" é uma missão só
                found.append([plain(link), "", section, folder[1] if folder else ""])
        elif italic is not None or brackets is not None:
            note = plain(italic if italic is not None else brackets).strip(" ()")
            if found and note:
                found[-1][1] = f"{found[-1][1]}; {note}".strip("; ")
            elif note:
                found.append(["", note, section, ""])
        elif text:
            for part in re.split(r",|\n", text):
                part = plain(part).strip(" .;:-&")
                if len(part) > 1 and part.lower() not in ("and", "or"):
                    found.append([part, "", section, ""])
    return [Place(n, note, s, shop, link) for n, note, s, link in found]


# A tabela "Attainable In", na ordem em que a página escreve os jogos ("S" é Sun ou Silver conforme o lugar).
ATTAINABLE = ("rb y", "gs", "c", "rs", "e", "frlg", "dp", "pt", "hgss", "hgss", "bw", "bw", "b2w2", "b2w2", "xy", "xy", "oras", "oras",
              "sm", "sm", "usum", "usum", "lgpe", "lgpe", "swsh", "swsh", "bdsp", "pla", "sv", "za")


def attainable(page):
    """jogo -> a Serebii diz que dá para ter o item nele; jogo que a tabela não traz fica de fora."""
    found = {}
    if (at := page.find(">Attainable In<")) >= 0:
        body = page[at:].split("</table>", 1)[0]
        marks = [plain(text) for attributes, text in re.findall(r"<td([^>]*)>(.*?)</td>", body, re.S) if "fooevo" not in attributes]
        for games, mark in zip(ATTAINABLE, marks):
            for game in games.split():
                found[game] = found.get(game, False) or "Yes" in mark
    return found


def money(text):
    m = re.search(r"([\d,]+)", text)
    return int(m[1].replace(",", "")) if m else None


def parse(page):
    title = NAME.search(page)
    name = plain(title[1]) if title else ""
    out, buy, sell = {}, None, None
    if m := re.search(r"Purchase Price(?:[:\s]|<[^>]+>)*([^<]*)", page):
        buy = money(m[1])
    if m := re.search(r"Sell Price(?:[:\s]|<[^>]+>)*([^<]*)", page):
        sell = money(m[1])
    pickup = set()
    for heading, shop in (("Locations", False), ("Shopping Details", True), ("PickUp Details", None)):
        for row in table(page, heading):
            games, cell = [], None
            for attributes, body in cells(row):
                if "fooinfo" in attributes:
                    cell = body
                elif key := VERSIONS.get(squash(plain(body)).replace("letsgopikachueevee", "letsgopikachu")):
                    games.append(tuple(key.split()))
                elif plain(body):
                    games.append(("?", plain(body)))
            if cell is None:
                continue
            if shop is None:
                pickup |= {g for g, _ in games} if "%" in cell else set()
                continue
            for place in places(cell, shop):
                out.setdefault(place, [])
                out[place] += [g for g in games if g not in out[place]]
    return Page(name, buy, sell, out, "Event Distributions For" in page, attainable(page), pickup)
