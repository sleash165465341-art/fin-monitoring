"""Build a local combined sanctions snapshot; missing sources are explicit."""
import json
from datetime import date,datetime,timezone
from update_ofac import ROOT,atomic
SOURCES={"UA":"ua-sanctions.json","EU":"eu-consolidated.json","US":"ofac-sdn.json","UN":"un-consolidated.json","UK":"uk-sanctions.json"}
def combine(root):
    records=[]; coverage={}
    for j,filename in SOURCES.items():
        try:
            data=json.loads((root/filename).read_text(encoding="utf-8"))
            rows=data["records"]; meta=data["metadata"]
            if not isinstance(meta,dict): raise ValueError("invalid metadata")
            if not isinstance(rows,list) or not rows: raise ValueError("empty source")
            normalized=[]
            for r in rows:
                if not isinstance(r,dict) or r.get("jurisdiction",j)!=j: raise ValueError("invalid jurisdiction")
                name=r["name"]
                aliases=r.get("aliases",[])
                ids=r.get("identifiers",[r["id"]] if "id" in r else [])
                if not isinstance(name,str) or not name.strip() or any(not isinstance(v,list) or any(not isinstance(x,str) for x in v) for v in (aliases,ids)): raise ValueError("invalid record")
                day=r.get("asOf")
                if day is not None and (date.fromisoformat(day).isoformat()!=day or date.fromisoformat(day)>datetime.now(timezone.utc).date()): raise ValueError("invalid date")
                source=r.get("source") or meta.get("source")
                if not isinstance(source,str) or not source.strip(): raise ValueError("missing source")
                normalized.append({"name":name,"aliases":aliases,"identifiers":ids,"jurisdiction":j,"source":source,"asOf":day})
            records.extend(normalized)
            coverage[j]={"status":"loaded","count":len(normalized),"unknownDate":sum(r["asOf"] is None for r in normalized),"originVerified":False}
        except (OSError,ValueError,KeyError,TypeError) as exc:
            coverage[j]={"status":"unavailable","error":type(exc).__name__}
    return {"generatedAt":datetime.now(timezone.utc).isoformat(),"coverage":coverage,"records":records}
def main():
    ROOT.mkdir(parents=True,exist_ok=True)
    result=combine(ROOT)
    if not result["records"]: raise SystemExit("No usable sources; previous snapshot retained")
    atomic(ROOT/"combined.json",json.dumps(result,ensure_ascii=False).encode())
if __name__=="__main__": main()
