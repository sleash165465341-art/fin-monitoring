"""Pilot OFAC SDN downloader. Run manually with Python 3; no client data."""
import csv, io, json, os, tempfile, hashlib
import xml.etree.ElementTree as ET
from pathlib import Path
from datetime import datetime, timezone
from urllib.request import urlopen
URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.XML"
ROOT = Path(os.environ.get("FM_SANCTIONS_DIR", "var/sanctions"))
def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        f.write(data)
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    event = {"source": URL, "checkedAt": datetime.now(timezone.utc).isoformat()}
    try:
        with urlopen(URL, timeout=60) as response:
            raw = response.read(50_000_001)
            event["lastModified"] = response.headers.get("Last-Modified")
        if len(raw)>50_000_000: raise ValueError("size limit")
        if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper(): raise ValueError("unsafe XML")
        root=ET.fromstring(raw)
        for node in root.iter(): node.tag=node.tag.split("}")[-1]
        def name(node):
            return " ".join((node.findtext(k) or "").strip() for k in ("firstName","lastName")).strip()
        rows=[]
        for entry in root.findall(".//sdnEntry"):
            uid=(entry.findtext("uid") or "").strip()
            label=name(entry)
            if not uid.isdigit() or not label: raise ValueError("invalid SDN entry")
            aliases=sorted({name(x) for x in entry.findall("./akaList/aka") if name(x)})
            rows.append({"id":uid,"name":label,"aliases":aliases,"identifiers":[uid],"jurisdiction":"US","source":URL,"asOf":None})
        if len(rows)<100: raise ValueError("unexpected SDN XML structure")
        event.update(status="success",count=len(rows),sha256=hashlib.sha256(raw).hexdigest())
        snapshot={"metadata":event,"records":rows}
        atomic(ROOT/"ofac-sdn.json",json.dumps(snapshot,ensure_ascii=False).encode())
    except Exception as exc:
        event.update(status="error",error=str(exc))
        raise
    finally:
        with (ROOT/"updates.jsonl").open("a",encoding="utf-8") as f:
            f.write(json.dumps(event,ensure_ascii=False)+"\n")
if __name__=="__main__":
    main()
