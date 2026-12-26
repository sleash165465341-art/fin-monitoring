import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from update_news import parse
class NewsTests(unittest.TestCase):
 def test_good(self):
  self.assertEqual(len(parse(b'<rss><channel><item><title>Test</title><link>https://fiu.gov.ua/test</link><pubDate>Fri, 25 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>',"fiu.gov.ua")),1)
 def test_reject(self):
  for raw in [b'<html/>',b'<!DOCTYPE rss><rss/>',b'<rss><channel><item><title>X</title><link>https://other.example/test</link></item></channel></rss>']:
   with self.assertRaises(ValueError):parse(raw,"fiu.gov.ua")
