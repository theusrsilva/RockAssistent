"""Traduz o que a Serebii escreve ao lado de cada item para os nossos códigos de jeito de pegar e condição."""
import re

# Frases que não são um lugar: (regex no nome, método).
PHRASES = tuple((re.compile(p, re.I), m) for p, m in (
    (r"pick\s?up( item)?|found with pickup.*", "pickup"),
    (r"item printer", "item_printer"),
    (r"cram-o-matic", "cram_o_matic"),
    (r"digging duo", "digging_duo"),
    (r"crafting|can be crafted.*", "crafting"),
    (r"(side|main) mission \d+.*", "mission"),
    (r"in .*hyperspace.*|.*in hyperspace battle zone", "hyperspace"),
    (r"ogre oustin.*", "ogre_oustin"),
    (r"on floor in space-time.*|space-time distortion.*", "distortion"),
    (r"hidden items on overworld|floating poke ball|gold bonus poke ball|on (the )?floor.*|sparkling.*", "found"),
    (r"(walk|return|hold) .*pok.ball plus.*|in the pok.ball plus|is outside of its pok.ball|walk with", "poke_ball_plus"),
    (r"catch/transfer.*", "catch"),
    (r"destroy|breaking .*", "smash"),
    (r"farm harvest", "farm"),
    (r"drop(ped)? (item|reward|from|by).*", "drop"),
    (r".*pok.dex completion reward.*", "dex_reward"),
    (r"from wild pok.mon that come into your camp", "camp"),
    (r"raid battles.*|.*max raid.*|.*tera raid.*|.*☆.*", "raid"),
    (r".*path of (tenacity|solitude).*|.*eternal battle reverie.*", "battle_reward"),
    (r"(normal|super|hyper|master) rank|.*contest.*", "contest"),
    (r"return with a pok.mon from a pok.job|pok.jobs?", "poke_job"),
    (r"z-a (battle club|infinite royale|royale).*|ranked battle.*|battle club.*", "battle_reward"),
    (r"exchange .*w with .*", "watts"),
    (r"berry trees.*|apricorn trees.*|under trees", "tree"),
    (r"hidden in ground.*|.*dug up by.*", "dig"),
    (r".*ore deposits?.*|on cliffsides|snow piles.*|leaf piles.*|haystacks.*|boxes in.*", "gather"),
    (r"fishing.*", "fishing"),
    (r"found by .*|partner pok.mon gift|talk to following pok.mon.*", "partner"),
    (r"caf. gift|start of game|in your bag.*", "gift"),
    (r"talk to other players.*|from secret pal.*", "players"),
    (r"super training", "super_training"),
    (r".*mass outbreak.*", "outbreak"),
    (r"defeat .*", "battle_reward"),
))

# Notas ao lado de um lugar.
NOTES = tuple((re.compile(p, re.I), m) for p, m in (
    (r"dowsing|hidden", "hidden"), (r"\d+\+? steps", "pokewalker"), (r"(dust|dirt) ?cloud", "dust_cloud"),
    (r"lottery", "lottery"), (r"bug.catching", "contest"), (r"(blue|red|green|yellow) shard", "exchange"),
    (r"\bBP\b|battle points", "bp"), (r"\bcoins\b", "coins"), (r"held by|attached to", "attached"),
    (r"^(defeat|beat|after defeating|lose)\b|\bpwt\b|rank infinite|tournament", "battle_reward"),
    (r"\b(gift|from|give|show|owner|manager|president|maker|man|woman|girl|boy|aide|master|souvenir|savings|grunt|lady|guy)\b", "gift"),
))
CONDITIONS = tuple((re.compile(p, re.I), c) for p, c in (
    (r"(mon|tues|wednes|thurs|fri|satur|sun)days?", "weekday"), (r"daily|once a day|per day|every day", "daily"),
    (r"(spring|summer|autumn|winter) only|in (spring|summer|autumn|winter)", "season"), (r"high tide", "high_tide"), (r"low tide", "low_tide"),
    (r"post.?game|after (the )?(elite|champion|hall|league|beating|completing|national)|national dex|rank infinite", "post_game"),
    (r"random|chance", "random"),
))

# Seções em negrito que mudam o jeito de pegar.
SECTIONS = ((re.compile(r"raid", re.I), "raid"), (re.compile(r"request|mission|quest", re.I), "mission"), (re.compile(r"carried", re.I), "carried"))


def phrase(name):
    """Método de um nome que não é lugar, ou None."""
    return next((m for p, m in PHRASES if p.fullmatch(name.strip())), None)


def note(text):
    """(método ou None, condição ou None) da nota."""
    return next((m for p, m in NOTES if p.search(text)), None), next((c for p, c in CONDITIONS if p.search(text)), None)


def section(text):
    return next((m for p, m in SECTIONS if text and p.search(text)), None)
