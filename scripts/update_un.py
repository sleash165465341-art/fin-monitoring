"""Pilot UN consolidated list downloader; manual execution."""
import json, hashlib
from datetime import datetime, timezone
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from update_ofac import ROOT, atomic
URL = "https://scsanctions.un.org/resources/xml/en/consolidated.xml"
def normalize(raw):
    root = ET.fromstring(raw)
    rows = []
    for node in root.findall(".//INDIVIDUAL") + root.findall(".//ENTITY"):
        name = " ".join((node.findtext(k) or "").strip() for k in ("FIRST_NAME","SECOND_NAME","THIRD_NAME","FOURTH_NAME")).strip()
        if not name: raise ValueError("missing name")
        aliases = sorted({a.text.strip() for a in node.findall(".//ALIAS_NAME") if a.text and a.text.strip()})
        ids = [v.strip() for k in ("DATAID","REFERENCE_NUMBER") if (v:=node.findtext(k)) and v.strip()]
        rows.append({"name":name,"aliases":aliases,"identifiers":ids,"jurisdiction":"UN","source":URL})
    if len(rows)<100: raise ValueError("unexpected list size")
    return rows
def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    event={"source":URL,"checkedAt":datetime.now(timezone.utc).isoformat()}
    try:
        with urlopen(URL,timeout=60) as response:
            raw=response.read(50_000_001)
            event["lastModified"]=response.headers.get("Last-Modified")
        if len(raw)>50_000_000: raise ValueError("size limit")
        if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper(): raise ValueError("DTD prohibited")
        rows=normalize(raw)
        event.update(status="success",count=len(rows),sha256=hashlib.sha256(raw).hexdigest())
        atomic(ROOT/"un-consolidated.json",json.dumps({"metadata":event,"records":rows},ensure_ascii=False).encode())
    except Exception as exc:
        event.update(status="error",error=str(exc))
        raise
    finally:
        with (ROOT/"updates.jsonl").open("a",encoding="utf-8") as f:
            f.write(json.dumps(event,ensure_ascii=False)+"\n")
if __name__=="__main__":
    main()
