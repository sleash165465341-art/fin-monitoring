"""Pilot EU financial sanctions XML importer. Configure verified official feed URL."""
import os, json, hashlib
from datetime import datetime, timezone
from urllib.parse import urlparse
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from update_ofac import ROOT, atomic
def allowed(url):
    p=urlparse(url)
    return p.scheme=="https" and p.hostname is not None and (p.hostname=="europa.eu" or p.hostname.endswith(".europa.eu")) and not p.username and not p.password
def normalize(raw, source):
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper(): raise ValueError("DTD prohibited")
    root=ET.fromstring(raw)
    rows=[]
    for node in root.iter():
        if node.tag.split("}")[-1]!="sanctionEntity": continue
        names=list(dict.fromkeys(n.get("wholeName","").strip() for n in node.iter() if n.tag.split("}")[-1]=="nameAlias" and n.get("wholeName","").strip()))
        if not names: raise ValueError("missing entity name")
        ids=[node.get("euReferenceNumber",""),node.get("logicalId","")]
        rows.append({"name":names[0],"aliases":names[1:],"identifiers":[v for v in ids if v],"jurisdiction":"EU","source":source})
    if len(rows)<100: raise ValueError("unexpected list size or schema")
    return rows
def main():
    ROOT.mkdir(parents=True,exist_ok=True)
    url=os.environ.get("FM_EU_FEED_URL","")
    event={"jurisdiction":"EU","checkedAt":datetime.now(timezone.utc).isoformat()}
    try:
        if not allowed(url): raise ValueError("configure verified HTTPS EU feed")
        with urlopen(url,timeout=60) as response:
            if not allowed(response.geturl()): raise ValueError("unexpected final host")
            raw=response.read(50_000_001)
            event["lastModified"]=response.headers.get("Last-Modified")
        if len(raw)>50_000_000: raise ValueError("size limit")
        rows=normalize(raw,"https://finance.ec.europa.eu/")
        event.update(status="success",count=len(rows),sha256=hashlib.sha256(raw).hexdigest())
        atomic(ROOT/"eu-consolidated.json",json.dumps({"metadata":event,"records":rows},ensure_ascii=False).encode())
    except Exception as exc:
        event.update(status="error",error=type(exc).__name__)
        raise
    finally:
        with (ROOT/"updates.jsonl").open("a",encoding="utf-8") as f:
            f.write(json.dumps(event,ensure_ascii=False)+"\n")
if __name__=="__main__":
    main()
