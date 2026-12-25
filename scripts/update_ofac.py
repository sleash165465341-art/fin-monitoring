"""Pilot OFAC SDN downloader. Run manually with Python 3; no client data."""
import csv, io, json, os, tempfile, hashlib
from pathlib import Path
from datetime import datetime, timezone
from urllib.request import urlopen
URL = "https://www.treasury.gov/ofac/downloads/sdn.csv"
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
        rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
        if len(rows)<100 or any(len(r)!=12 or not r[0].isdigit() or not r[1].strip() for r in rows):
            raise ValueError("unexpected SDN CSV structure")
        event.update(status="success", count=len(rows), sha256=hashlib.sha256(raw).hexdigest())
        snapshot = {"metadata":event,"records":[{"id":r[0],"name":r[1],"type":r[2],"program":r[3]} for r in rows]}
        atomic(ROOT/"ofac-sdn.json",json.dumps(snapshot,ensure_ascii=False).encode())
    except Exception as exc:
        event.update(status="error",error=str(exc))
        raise
    finally:
        with (ROOT/"updates.jsonl").open("a",encoding="utf-8") as f:
            f.write(json.dumps(event,ensure_ascii=False)+"\n")
if __name__=="__main__":
    main()
