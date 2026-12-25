import json, tempfile, unittest
from pathlib import Path
from combine_sanctions import combine, SOURCES
class ConsolidationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
    def put(self,j,rows):
        (self.root/SOURCES[j]).write_text(json.dumps({"metadata":{"source":"https://example.invalid/test"},"records":rows}),encoding="utf-8")
    def test_empty(self):
        result=combine(self.root)
        self.assertEqual(result["records"],[])
        self.assertTrue(all(x["status"]=="unavailable" for x in result["coverage"].values()))
    def test_five_sources(self):
        for j in SOURCES: self.put(j,[{"name":"Synthetic "+j,"jurisdiction":j,"aliases":["Test alias"],"identifiers":["TEST-"+j],"asOf":"2020-01-01"}])
        result=combine(self.root)
        self.assertEqual(len(result["records"]),5)
        self.assertTrue(all(x["status"]=="loaded" for x in result["coverage"].values()))
    def test_unknown_date(self):
        self.put("US",[{"name":"Synthetic","id":"123"}])
        result=combine(self.root)
        self.assertIsNone(result["records"][0]["asOf"])
        self.assertEqual(result["coverage"]["US"]["unknownDate"],1)
    def test_wrong_jurisdiction(self):
        self.put("UA",[{"name":"Synthetic","jurisdiction":"US"}])
        self.assertEqual(combine(self.root)["coverage"]["UA"]["status"],"unavailable")
    def test_corrupt_source(self):
        (self.root/SOURCES["EU"]).write_text("{")
        self.put("UN",[{"name":"Synthetic"}])
        result=combine(self.root)
        self.assertEqual(len(result["records"]),1)
        self.assertEqual(result["coverage"]["EU"]["status"],"unavailable")
    def test_missing_source(self):
        (self.root/SOURCES["UK"]).write_text(json.dumps({"metadata":{},"records":[{"name":"Synthetic"}]}))
        self.assertEqual(combine(self.root)["coverage"]["UK"]["status"],"unavailable")
if __name__=="__main__": unittest.main()
