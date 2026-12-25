"""Manual import of normalized Ukrainian sanctions records, not a native DRS parser."""
import argparse, json, hashlib
from datetime import datetime, timezone, date
from pathlib import Path
from update_ofac import ROOT, atomic
def normalize(raw):
    rows=json.loads(raw)
    if not isinstance(rows,list) or not rows: raise ValueError("empty or invalid dataset")
    for r in rows:
        if not isinstance(r,dict) or r.get("jurisdiction")!="UA": raise ValueError("invalid jurisdiction")
        for k in ("name","source","asOf"):
            if not isinstance(r.get(k),str) or not r[k].strip(): raise ValueError("missing "+k)
        if date.fromisoformat(r["asOf"]).isoformat()!=r["asOf"] or date.fromisoformat(r["asOf"])>datetime.now(timezone.utc).date(): raise ValueError("invalid date")
        for k in ("aliases","identifiers"):
            if not isinstance(r.get(k),list) or any(not isinstance(x,str) or not x.strip() for x in r[k]): raise ValueError("invalid "+k)
    return rows
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("file",type=Path)
    args=parser.parse_args()
    ROOT.mkdir(parents=True,exist_ok=True)
    event={"jurisdiction":"UA","checkedAt":datetime.now(timezone.utc).isoformat(),"originVerified":False,"mode":"manual-normalized-import"}
    try:
        with args.file.open("rb") as f: raw=f.read(50_000_001)
        if len(raw)>50_000_000: raise ValueError("size limit")
        rows=normalize(raw)
        event.update(status="success",count=len(rows),sha256=hashlib.sha256(raw).hexdigest())
        atomic(ROOT/"ua-sanctions.json",json.dumps({"metadata":event,"records":rows},ensure_ascii=False).encode())
    except Exception as exc:
        event.update(status="error",error=type(exc).__name__)
        raise
    finally:
        with (ROOT/"updates.jsonl").open("a",encoding="utf-8") as f:
            f.write(json.dumps(event,ensure_ascii=False)+"\n")
if __name__=="__main__":
    main()
