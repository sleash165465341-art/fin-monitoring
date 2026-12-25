"""Pilot UK Sanctions List CSV importer. Input must be obtained from the official UK list."""
import argparse,csv,io,json,hashlib
from pathlib import Path
from datetime import datetime,timezone,date
from update_ofac import ROOT,atomic
SOURCE="https://www.gov.uk/government/publications/the-uk-sanctions-list"
def normalize(raw,as_of):
    if date.fromisoformat(as_of).isoformat()!=as_of or date.fromisoformat(as_of)>datetime.now(timezone.utc).date(): raise ValueError("invalid source date")
    lines=raw.decode("utf-8-sig").splitlines(keepends=True)
    start=next((i for i,line in enumerate(lines[:20]) if "Unique ID" in line and "Name 1" in line),None)
    if start is None: raise ValueError("unrecognized header")
    reader=csv.DictReader(io.StringIO("".join(lines[start:])))
    if not {"Unique ID","Name 1"}.issubset(reader.fieldnames or []): raise ValueError("missing columns")
    groups={}
    for row in reader:
        uid=(row.get("Unique ID") or "").strip()
        name=" ".join((row.get("Name "+str(i)) or "").strip() for i in range(1,7)).strip()
        if not uid or not name: raise ValueError("missing ID or name")
        rec=groups.setdefault(uid,{"name":name,"aliases":[],"identifiers":[uid],"jurisdiction":"UK","source":SOURCE,"asOf":as_of})
        if name!=rec["name"] and name not in rec["aliases"]: rec["aliases"].append(name)
    if len(groups)<100: raise ValueError("unexpected list size")
    return list(groups.values())
def main():
    p=argparse.ArgumentParser()
    p.add_argument("file",type=Path)
    p.add_argument("--as-of",required=True)
    a=p.parse_args()
    ROOT.mkdir(parents=True,exist_ok=True)
    event={"jurisdiction":"UK","source":SOURCE,"checkedAt":datetime.now(timezone.utc).isoformat(),"originVerified":False}
    try:
        with a.file.open("rb") as f: raw=f.read(50_000_001)
        if len(raw)>50_000_000: raise ValueError("size limit")
        rows=normalize(raw,a.as_of)
        event.update(status="success",count=len(rows),sha256=hashlib.sha256(raw).hexdigest())
        atomic(ROOT/"uk-sanctions.json",json.dumps({"metadata":event,"records":rows},ensure_ascii=False).encode())
    except Exception as exc:
        event.update(status="error",error=type(exc).__name__)
        raise
    finally:
        with (ROOT/"updates.jsonl").open("a",encoding="utf-8") as f: f.write(json.dumps(event)+"\n")
if __name__=="__main__": main()
