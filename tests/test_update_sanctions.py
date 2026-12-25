import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from update_sanctions import parse_document
UN=b'''<CONSOLIDATED_LIST dateGenerated="2026-12-25"><INDIVIDUALS><INDIVIDUAL><DATAID>UN-1</DATAID><FIRST_NAME>TEST</FIRST_NAME><SECOND_NAME>PERSON</SECOND_NAME><INDIVIDUAL_ALIAS><ALIAS_NAME>TEST ALIAS</ALIAS_NAME></INDIVIDUAL_ALIAS></INDIVIDUAL></INDIVIDUALS><ENTITIES><ENTITY><DATAID>UN-2</DATAID><FIRST_NAME>TEST COMPANY</FIRST_NAME></ENTITY></ENTITIES></CONSOLIDATED_LIST>'''
UK='''<Designations><DateGenerated>2026-12-25</DateGenerated><Designation><UniqueID>UK-1</UniqueID><RegimeName>Test regime</RegimeName><IndividualEntityShip>Individual</IndividualEntityShip><Names><Name><Name1>TEST</Name1><Name6>PERSON</Name6><NameType>Primary Name</NameType></Name><Name><Name6>TEST ALIAS</Name6><NameType>Alias</NameType></Name></Names><NonLatinNames><NonLatinName><NameNonLatinScript>ТЕСТ</NameNonLatinScript></NonLatinName></NonLatinNames></Designation></Designations>'''.encode('utf-8')
OFAC=b'''<sdnList xmlns="https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/XML"><publshInformation><Publish_Date>12/25/2026</Publish_Date><Record_Count>1</Record_Count></publshInformation><sdnEntry><uid>OFAC-1</uid><firstName>TEST</firstName><lastName>PERSON</lastName><akaList><aka><firstName>ALIAS</firstName><lastName>PERSON</lastName></aka></akaList><programList><program>TEST-PROGRAM</program></programList></sdnEntry></sdnList>'''
class FeedParserTests(unittest.TestCase):
 def test_un_individual_entity_aliases_date(self):
  date,rows=parse_document("un",UN); self.assertEqual(date,"2026-12-25"); self.assertEqual(len(rows),2); self.assertIn("TEST ALIAS",rows[0]["names"]); self.assertEqual(rows[1]["id"],"UN-2")
 def test_uk_names_aliases_non_latin_date(self):
  date,rows=parse_document("uk",UK); self.assertEqual(date,"2026-12-25"); self.assertIn("TEST PERSON",rows[0]["names"]); self.assertIn("TEST ALIAS",rows[0]["names"]); self.assertIn("ТЕСТ",rows[0]["names"])
 def test_ofac_legacy_schema_alias_program_count(self):
  date,rows=parse_document("ofac_sdn",OFAC); self.assertEqual(date,"2026-12-25"); self.assertIn("ALIAS PERSON",rows[0]["names"]); self.assertIn("TEST-PROGRAM",rows[0]["status"])
 def test_non_sdn_uses_legacy_parser(self):
  _,rows=parse_document("ofac_non_sdn",OFAC); self.assertEqual(rows[0]["id"],"OFAC-1")
 def test_un_iso_datetime_date(self):
  raw=UN.replace(b"2026-12-25",b"2026-12-25T14:30:00Z")
  date,_=parse_document("un",raw); self.assertEqual(date,"2026-12-25")
 def test_reject_wrong_root(self):
  with self.assertRaises(ValueError): parse_document("un",b"<html>not a list</html>")
 def test_reject_dtd(self):
  with self.assertRaises(ValueError): parse_document("un",b'<!DOCTYPE x [<!ENTITY a "x">]><CONSOLIDATED_LIST/>')
 def test_reject_duplicate_ids(self):
  broken=b'''<CONSOLIDATED_LIST dateGenerated="2026-12-25"><INDIVIDUALS><INDIVIDUAL><DATAID>1</DATAID><FIRST_NAME>A</FIRST_NAME></INDIVIDUAL><INDIVIDUAL><DATAID>1</DATAID><FIRST_NAME>B</FIRST_NAME></INDIVIDUAL></INDIVIDUALS><ENTITIES/></CONSOLIDATED_LIST>'''
  with self.assertRaises(ValueError): parse_document("un",broken)
 def test_reject_bad_ofac_record_count(self):
  with self.assertRaises(ValueError): parse_document("ofac_sdn",OFAC.replace(b"<Record_Count>1</Record_Count>",b"<Record_Count>9</Record_Count>"))
if __name__=="__main__": unittest.main()
