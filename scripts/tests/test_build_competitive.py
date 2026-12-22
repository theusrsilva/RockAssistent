"""Testes do scripts/build-competitive.py: leitura das tabelas do Showdown (texto TS) e o arquivo gerado."""
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
spec = importlib.util.spec_from_file_location("build_competitive", ROOT / "scripts" / "build-competitive.py")
bc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bc)

TABLE = """export const Items = {
\tabomasite: {
\t\tname: "Abomasite",
\t\tmegaStone: { "Abomasnow": "Abomasnow-Mega" },
\t\tonTakeItem(item, source) {
\t\t\treturn true;
\t\t},
\t\tnum: 674,
\t\tgen4: {
\t\t\tshortDesc: "Antigo.",
\t\t},
\t\tshortDesc: "Novo.", // nota
\t},
\tsnow: { inherit: true, num: 5 },
};
"""


class Reading(unittest.TestCase):
    def test_entries(self):
        table = bc.entries(TABLE)
        self.assertEqual(table["abomasite"]["megaStone"], {"Abomasnow": "Abomasnow-Mega"})
        self.assertEqual(table["abomasite"]["num"], 674)
        self.assertEqual(bc.text_of(table["abomasite"]), ["Novo.", {"4": "Antigo."}])
        self.assertEqual(table["snow"], {"inherit": True, "num": 5})

    def test_code_is_not_data(self):
        self.assertIsNone(bc.value("(a) => process.exit()"))

    def test_mod_inherits_or_replaces(self):
        base = {"a": {"x": 1, "y": 2}, "b": {"x": 1}}
        out = bc.patched(base, {"a": {"inherit": True, "y": 3}, "b": {"z": 1}})
        self.assertEqual((out["a"]["x"], out["a"]["y"], out["b"]), (1, 3, {"z": 1}))

    def test_champions_pp(self):
        self.assertEqual(bc.champions_pp({"pp": 5}), 8)
        self.assertEqual(bc.champions_pp({"pp": 40}), 20)
        self.assertEqual(bc.champions_pp({"pp": 1, "noPPBoosts": True}), 1)


class Generated(unittest.TestCase):
    def test_file(self):
        text = bc.OUT.read_text(encoding="utf-8")
        data = json.loads(text)
        self.assertEqual(bc.render(data), text)
        self.assertIn(bc.COMMIT, json.dumps(data["source"]))
        self.assertGreater(len(data["champions"]["species"]), 300)


if __name__ == "__main__":
    unittest.main()
