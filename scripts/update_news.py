"""Probe public RSS endpoints, publish metadata only. Preserve last successful result."""
import json, pathlib, urllib.request, urllib.parse, datetime, email.utils, xml.etree.ElementTree as ET
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/"public/data/news/feed-status.json"
FEEDS={"ДСФМ":"https://fiu.gov.ua/news.rss","Академія":"https://fiu.academy/feed/"}
def parse(raw,host):
    if len(raw)>2000000 or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper(): raise ValueError("unsafe XML")
    root=ET.fromstring(raw)
    if root.tag!="rss": raise ValueError("expected RSS")
    items=root.findall("./channel/item")
    if not items: raise ValueError("empty feed")
    rows=[]
    for item in items[:30]:
        title=" ".join((item.findtext("title") or "").split())[:300]
        url=(item.findtext("link") or "").strip()
        p=urllib.parse.urlsplit(url)
        if not title or p.scheme!="https" or p.hostname!=host or p.username or p.password: continue
        date=""
        try: date=email.utils.parsedate_to_datetime(item.findtext("pubDate") or "").date().isoformat()
        except (ValueError,TypeError,OverflowError): pass
        rows.append({"title":title,"url":url,"date":date})
    if not rows: raise ValueError("no valid source links")
    return rows
def main():
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    old={}
    if OUT.exists():
        try: old=json.loads(OUT.read_text(encoding="utf-8")).get("sources",{})
        except (ValueError,OSError): pass
    out={}
    for name,url in FEEDS.items():
        last=old.get(name,{})
        try:
            req=urllib.request.Request(url,headers={"User-Agent":"Finmonitoring public RSS reader/1.0","Accept":"application/rss+xml,application/xml,text/xml"})
            with urllib.request.urlopen(req,timeout=25) as r:
                if urllib.parse.urlsplit(r.geturl()).hostname!=urllib.parse.urlsplit(url).hostname: raise ValueError("unexpected redirect")
                rows=parse(r.read(2000001),urllib.parse.urlsplit(url).hostname)
            out[name]={"url":url,"state":"ok","checkedAt":now,"lastSuccess":now,"items":rows}
        except Exception as e:
            out[name]={"url":url,"state":"unavailable","checkedAt":now,"lastSuccess":last.get("lastSuccess"),"items":last.get("items",[]),"error":type(e).__name__}
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps({"schema":1,"sources":out},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    tmp.replace(OUT)
if __name__=="__main__": main()
