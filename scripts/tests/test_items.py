"""Testes dos leitores da Itemdex (scripts/itemdata e scripts/build-items.py) com páginas e mapas mínimos."""
import importlib.util
import sys
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCRIPTS))
from itemdata import areas, machines, methods, serebii  # noqa: E402

spec = importlib.util.spec_from_file_location("build_items", SCRIPTS / "build-items.py")
build_items = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_items)

PAGE = """<title>Serebii.net ItemDex - Fire Stone</title>
<table><tr><td colspan="7" class="fooevo">Locations</td></tr>
<tr><td class="firered">FireRed</td><td class="leafgreen">LeafGreen</td><td class="fooinfo">
<a href="/pokearth/kanto/celadoncity.shtml">Celadon City</a> <i>From the old man</i>, <a href="/pokearth/kanto/route1.shtml">Route 1</a></td></tr>
<tr><td class="sword">Sword</td><td class="fooinfo"><b>Raid Battles</b><br /><a href="/x/">4 Star Raids</a></td></tr></table>
<table><tr><td class="fooevo">Shopping Details</td></tr>
<tr><td class="firered">FireRed</td><td class="fooinfo"><a href="/pokearth/kanto/celadoncity.shtml">Celadon City</a></td></tr></table>"""

AREAS = [{"id": "celadon", "name": "Celadon City", "kind": "city", "order": 1}, {"id": "route-1", "name": "Route 1", "kind": "route", "order": 2},
         {"id": "lost-cave", "name": "Lost Cave", "kind": "cave", "order": 3}]


class SerebiiTest(unittest.TestCase):
    def setUp(self):
        self.page = serebii.parse(PAGE)
        self.index = areas.AreaIndex(AREAS)

    def read(self, game):
        return build_items.from_serebii(game, self.page, self.index, {}, build_items.collections.Counter())[0]

    def test_name_and_games(self):
        self.assertEqual(self.page.name, "Fire Stone")
        self.assertEqual({g for where in self.page.places.values() for g, _ in where}, {"frlg", "swsh"})

    def test_places_become_our_codes(self):
        self.assertEqual(self.read("frlg"), [
            ("gift", "celadon", None, None, None, ()),
            ("found", "route-1", None, None, None, ()),
            ("shop", "celadon", None, None, None, ("firered",))])

    def test_raid_section_has_no_place(self):
        self.assertEqual(self.read("swsh"), [("raid", None, None, None, None, ("sword",))])

    def test_pickup_table_with_a_link_in_the_title(self):
        page = serebii.parse(PAGE + """<table><tr><td class="fooevo"><a href="/abilitydex/pickup.shtml"><b>PickUp</b></a> Details</td></tr>
<tr><td class="heartgold">HeartGold</td><td class="soulsilver">SoulSilver</td><td class="fooinfo">Level 81-90 - 1%</td></tr></table>""")
        self.assertEqual(page.pickup, {"hgss"})
        self.assertEqual(page.places, self.page.places)

    def test_mission_number_and_name_are_one_place(self):
        found = serebii.places('Side Mission 68: <a href="/legendsz-a/sidemissions/x.shtml"><u>The Best Use</u></a>', False)
        self.assertEqual([p.name for p in found], ["Side Mission 68: The Best Use"])
        self.assertEqual(methods.phrase(found[0].name), "mission")

    def test_other_games_get_nothing(self):
        self.assertEqual(self.read("sv"), [])


class MethodsTest(unittest.TestCase):
    def test_phrases_and_notes(self):
        self.assertEqual(methods.phrase("Item Printer"), "item_printer")
        self.assertIsNone(methods.phrase("Celadon City"))
        self.assertEqual(methods.note("Hidden, Requires Dowsing Machine"), ("hidden", None))
        self.assertEqual(methods.note("Wesley, Wednesday only"), (None, "weekday"))
        self.assertEqual(methods.section("Request Rewards"), "mission")


class MachinesTest(unittest.TestCase):
    def test_cell_of_each_machine(self):
        page = ('<tr><td class="fooinfo">TM01</td><td class="fooinfo"><a href="/attackdex-dp/x.shtml">Focus Punch</a></td>'
                '<td class="fooinfo">Text.</td><td class="fooinfo">Celadon City</td></tr>'
                '<tr><td class="fooinfo" rowspan="3"> TM002 </td><td class="fooinfo"><a href="/attackdex-sv/y.shtml">Charm</a></td></tr>'
                '<tr><td class="fooinfo" colspan="6">Location: <a href="/pokearth/z.shtml">Route 1</a></td></tr>')
        self.assertEqual([(slug, serebii.plain(cell)) for slug, cell in machines.cells(page)], [("tm01", "Celadon City"), ("tm02", "Route 1")])


class AreasTest(unittest.TestCase):
    def test_place_wins_unless_it_is_a_city(self):
        index = areas.AreaIndex(AREAS)
        self.assertEqual(index.of_map("FiveIsland_LostCave_Room1", "LOST_CAVE"), "lost-cave")
        self.assertEqual(index.of_map("CeladonCity_DepartmentStore_1F", "CELADON_CITY"), "celadon")

    def test_attainable_table_says_which_games_have_the_item(self):
        label, mark = '<td class="fooevo">{}</td>', '<td class="cen">{}</td>'
        page = "".join(["<table>", label.format("Attainable In"), "<tr>", *(label.format(i) for i in range(28)), "</tr>",
                        *(mark.format("<br />Yes" if i in (18, 27) else "&nbsp;") for i in range(28)), "</table>"])
        found = serebii.attainable(page)
        self.assertEqual((found["sm"], found["pla"], found["bdsp"], found.get("sv")), (True, True, False, None))
        self.assertEqual(serebii.attainable("<p>nada</p>"), {})

    def test_machine_page_phrases_never_become_places(self):
        index = areas.AreaIndex(AREAS)
        read = lambda name: list(machines.one(serebii.Place(name, "", None, False, ""), index))  # noqa: E731
        self.assertEqual([p[0] for p in read("Exchange from Game Arcade")], ["coins"])
        self.assertEqual(read("Click Here for Full Details"), [])
        self.assertEqual(read("Deserted Escape Path"), [])
        self.assertEqual([p[2] for p in read("Amity Square")], ["Amity Square"])

    def test_spot_does_not_repeat_the_area(self):
        self.assertEqual(build_items.without_area("Mt Ember Exterior", "Mt. Ember"), "Exterior")
        self.assertEqual(build_items.without_area("Silph Co 5F", "Saffron City"), "Silph Co 5F")

    def test_readable(self):
        self.assertEqual(areas.readable("ROUTE_9"), "Route 9")


if __name__ == "__main__":
    unittest.main()
