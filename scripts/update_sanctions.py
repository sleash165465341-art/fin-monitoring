#!/usr/bin/env python3
"""Fetch and validate public sanctions feeds; publish a normalized static snapshot."""
from __future__ import annotations
import hashlib, json, os, re, sys, tempfile, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUTPUT=ROOT/"public"/"data"/"sanctions"/"auto-lists.json"
MAX_BYTES=60*1024*1024
USER_AGENT="FinmonitoringSanctionsUpdater/1.0 (+https://github.com/sleash165465341-art/fin-monitoring)"
SOURCES={
 "un":{"label":"ООН — Consolidated List","url":"https://scsanctions.un.org/resources/xml/en/consolidated.xml","min_count":100},
 "uk":{"label":"Велика Британія — UK Sanctions List","url":"https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml","min_count":500},
 "ofac_sdn":{"label":"OFAC — SDN","url":"https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.XML","min_count":100},
 "ofac_non_sdn":{"label":"OFAC — Consolidated Non-SDN","url":"https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONSOLIDATED.XML","min_count":20},
}
def lname(tag): return tag.rsplit("}",1)[-1]
def children(node,name): return [x for x in list(node) if lname(x.tag)==name]
def first(node,name): return next(iter(children(node,name)),None)
def value(node,name):
 x=first(node,name)
 return (x.text or "").strip() if x is not None else ""
def descendants(node,name): return [x for x in node.iter() if lname(x.tag)==name]
def unique(values):
 out=[]; seen=set()
 for item in values:
  item=" ".join((item or "").split()); key=item.casefold()
  if item and key not in seen: seen.add(key); out.append(item)
 return out
def date_iso(raw,formats=("%Y-%m-%d","%m/%d/%Y","%d/%m/%Y")):
 raw=(raw or "").strip()
 try:
  parsed=datetime.fromisoformat(raw.replace("Z","+00:00"))
  return parsed.date().isoformat()
 except ValueError: pass
 for fmt in formats:
  try: return datetime.strptime(raw,fmt).date().isoformat()
  except ValueError: pass
 return raw if re.fullmatch(r"\d{4}-\d{2}-\d{2}",raw) else None
def validate_rows(rows,label):
 if not rows: raise ValueError(label+": empty list")
 seen=set()
 for row in rows:
  ident=str(row.get("id") or "").strip(); names=unique(row.get("names") or [])
  if not ident or not names: raise ValueError(label+": entry without identifier or name")
  if ident in seen: raise ValueError(label+": duplicate identifier "+ident)
  seen.add(ident); row["id"]=ident; row["names"]=names
 return rows
def parse_un(root):
 if lname(root.tag)!="CONSOLIDATED_LIST": raise ValueError("UN: expected CONSOLIDATED_LIST root")
 rows=[]
 for section_name,record_name in (("INDIVIDUALS","INDIVIDUAL"),("ENTITIES","ENTITY")):
  section=first(root,section_name)
  if section is None: raise ValueError("UN: missing "+section_name)
  for node in children(section,record_name):
   main=" ".join(value(node,k) for k in ("FIRST_NAME","SECOND_NAME","THIRD_NAME","FOURTH_NAME")).strip()
   names=[main,value(node,"NAME_ORIGINAL_SCRIPT")]
   names.extend((x.text or "").strip() for x in descendants(node,"ALIAS_NAME"))
   rows.append({"id":value(node,"REFERENCE_NUMBER") or value(node,"DATAID"),"names":unique(names),"status":"UN; verify regime and measures"})
 return date_iso(root.attrib.get("dateGenerated","")),validate_rows(rows,"UN")
def parse_uk(root):
 if lname(root.tag)!="Designations": raise ValueError("UK: expected Designations root")
 rows=[]; dates=[]
 for node in children(root,"Designation"):
  names=[]; block=first(node,"Names")
  if block is not None:
   for n in children(block,"Name"):
    names.append(" ".join(value(n,"Name"+str(i)) for i in range(1,7)).strip())
  nonlatin=first(node,"NonLatinNames")
  if nonlatin is not None:
   for n in children(nonlatin,"NonLatinName"):
    names.append(value(n,"NameNonLatinScript") or value(n,"Name"))
  status=[value(node,"RegimeName"),value(node,"IndividualEntityShip"),value(node,"DesignationSource")]
  indicators=first(node,"SanctionsImposedIndicators")
  if indicators is not None: status.extend((x.text or "").strip() for x in indicators.iter() if x is not indicators)
  updated=value(node,"LastUpdated")
  parsed=date_iso(updated,("%d/%m/%Y","%Y-%m-%d")) if updated else None
  if parsed: dates.append(parsed)
  rows.append({"id":value(node,"UniqueID"),"names":unique(names),"status":"; ".join(unique(status)) or "UK; verify regime and measures"})
 root_date=value(root,"DateGenerated") or root.attrib.get("DateGenerated","")
 list_date=date_iso(root_date,("%Y-%m-%d","%d/%m/%Y")) if root_date else (max(dates) if dates else None)
 return list_date,validate_rows(rows,"UK")
def parse_ofac(root):
 if lname(root.tag)!="sdnList": raise ValueError("OFAC: expected legacy sdnList XML (advanced XML unsupported)")
 info=first(root,"publshInformation")
 if info is None: raise ValueError("OFAC: missing publshInformation")
 rows=[]
 for node in children(root,"sdnEntry"):
  names=[" ".join((value(node,"firstName"),value(node,"lastName"))).strip()]
  aka_list=first(node,"akaList")
  if aka_list is not None:
   for aka in children(aka_list,"aka"): names.append(" ".join((value(aka,"firstName"),value(aka,"lastName"))).strip())
  programs=first(node,"programList")
  status="; ".join(unique([(x.text or "").strip() for x in children(programs,"program")])) if programs is not None else ""
  rows.append({"id":value(node,"uid"),"names":unique(names),"status":status or "OFAC; program not stated"})
 declared=value(info,"Record_Count")
 if not declared.isdigit() or int(declared)!=len(rows): raise ValueError("OFAC: Record_Count mismatch")
 return date_iso(value(info,"Publish_Date"),("%m/%d/%Y","%Y-%m-%d")),validate_rows(rows,"OFAC")
def parse_document(source_id,raw):
 if len(raw)>MAX_BYTES: raise ValueError(source_id+": file exceeds size limit")
 if b"<!DOCTYPE" in raw[:4096].upper() or b"<!ENTITY" in raw[:4096].upper(): raise ValueError(source_id+": DTD/entity declarations prohibited")
 try: root=ET.fromstring(raw)
 except ET.ParseError as exc: raise ValueError(source_id+": invalid XML: "+str(exc)) from exc
 if source_id=="un": return parse_un(root)
 if source_id=="uk": return parse_uk(root)
 if source_id in ("ofac_sdn","ofac_non_sdn"): return parse_ofac(root)
 raise ValueError("Unknown source "+source_id)
def download(url):
 request=urllib.request.Request(url,headers={"User-Agent":USER_AGENT,"Accept":"application/xml,text/xml;q=0.9,*/*;q=0.8","Cache-Control":"no-cache"})
 with urllib.request.urlopen(request,timeout=90) as response:
  if not response.geturl().startswith("https://"): raise ValueError("Source redirected away from HTTPS")
  data=response.read(MAX_BYTES+1)
 if not data or len(data)>MAX_BYTES: raise ValueError("Empty response or source exceeds size limit")
 return data
def update_snapshot():
 old={}
 if OUTPUT.exists():
  try: old=json.loads(OUTPUT.read_text(encoding="utf-8"))
  except (OSError,json.JSONDecodeError): old={}
 old_sources=old.get("sources",{}) if isinstance(old,dict) else {}
 new_sources={}; changed=False
 now=datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00","Z")
 for sid,cfg in SOURCES.items():
  raw=download(cfg["url"]); list_date,entries=parse_document(sid,raw)
  if len(entries)<cfg["min_count"]: raise ValueError(f"{sid}: suspiciously small list ({len(entries)} records)")
  digest=hashlib.sha256(raw).hexdigest(); previous=old_sources.get(sid,{})
  if previous.get("sha256")==digest and previous.get("entries") and previous.get("listDate")==list_date:
   new_sources[sid]=previous; print(f"UNCHANGED {sid}: {len(entries)} records; SHA-256 {digest}")
  else:
   changed=True
   new_sources[sid]={"label":cfg["label"],"url":cfg["url"],"sha256":digest,"retrievedAt":now,"listDate":list_date,"count":len(entries),"entries":entries}
   print(f"UPDATED {sid}: {len(entries)} records; SHA-256 {digest}")
 if not changed and OUTPUT.exists():
  print("All official source files are unchanged; no repository update needed."); return False
 payload={"schemaVersion":1,"generatedAt":now,"sources":new_sources,"limitations":["Only public UN, UK and OFAC legacy XML feeds are refreshed by this workflow.","EU, Ukraine NSDC and Ukrainian State Financial Monitoring Service require separate access or manual verification.","A matching name is a candidate, not a final sanctions decision."]}
 OUTPUT.parent.mkdir(parents=True,exist_ok=True)
 fd,tmp=tempfile.mkstemp(prefix="sanctions-",suffix=".json",dir=OUTPUT.parent)
 try:
  with os.fdopen(fd,"w",encoding="utf-8") as f: json.dump(payload,f,ensure_ascii=False,separators=(",",":")); f.write("\n")
  os.replace(tmp,OUTPUT)
 finally:
  if os.path.exists(tmp): os.unlink(tmp)
 print("Snapshot written:",OUTPUT); return True
if __name__=="__main__":
 try: update_snapshot()
 except Exception as exc:
  print("Sanctions update failed:",str(exc),file=sys.stderr); raise
