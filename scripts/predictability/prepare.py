"""Materialize the published WikiText rows and freeze the public dispatch input."""
import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

DATA_REV = "b08601e04326c79dfdd32d625aee71d232d685c3"
TOP_HEADING = re.compile(r"^= ([^=].*?[^=]|[^=]) =$")

def download(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "THETA-0-evaluation/1.0"}), timeout=70) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)

def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"))+"\n")

def wiki(out, split):
    import pyarrow.parquet as parquet
    file = out / (split + ".parquet")
    url = ("https://huggingface.co/datasets/Salesforce/wikitext/resolve/"+DATA_REV+
           "/wikitext-2-raw-v1/"+split+"-00000-of-00001.parquet?download=true")
    if not file.is_file():
        data = download(url)
        if data[:4] != b"PAR1" or data[-4:] != b"PAR1":
            raise ValueError("WikiText download is not a Parquet file")
        file.write_bytes(data)
    articles, article = [], None
    for text in parquet.read_table(file, columns=["text"])["text"].to_pylist():
        heading = TOP_HEADING.fullmatch(text.strip())
        if heading:
            title = heading.group(1)
            article = {"id": hashlib.sha256(title.encode()).hexdigest(), "prompt": title, "rows": []}
            articles.append(article)
        elif article is not None:
            article["rows"].append(text)
        elif text.strip():
            raise ValueError("Unexpected text before first article")
    for item in articles:
        item["target"] = "".join(item.pop("rows"))
    assert all(item["target"].strip() for item in articles)
    assert len({item["id"] for item in articles}) == len(articles)
    target=out/("wiki-"+split+".json")
    write(target, articles)
    metadata = {"source":url,"revision":DATA_REV,"parquet_sha256":hashlib.sha256(file.read_bytes()).hexdigest(),
                "article_file_sha256":hashlib.sha256(target.read_bytes()).hexdigest(),"articles":len(articles),
                "bytes":sum(len(row["target"].encode()) for row in articles)}
    write(out/("wiki-"+split+"-identity.json"), metadata)
    if split == "test":
        validation=json.loads((out/"wiki-validation.json").read_text())
        assert not {r["id"] for r in validation}.intersection(r["id"] for r in articles)
        assert not {r['target'] for r in validation}.intersection(r['target'] for r in articles)
    print(split,metadata["articles"],metadata["bytes"],metadata["article_file_sha256"])

def dispatches(out):
    path=out/"dispatches.json"
    if path.exists():
        raise FileExistsError("The snapshot already exists. Use its recorded hash.")
    status_url="https://frumscupper.io/api/status"
    before=json.loads(download(status_url)); raw=json.loads(download("https://frumscupper.io/api/posts"))
    after=json.loads(download(status_url))
    assert before["revision"]==after["revision"] and before["dispatchCount"]==after["dispatchCount"]==len(raw["posts"])
    posts=[{k:p.get(k,"") for k in ("id","slug","title","summary","body","revision","date")} for p in raw["posts"]]
    write(path,{"public_origin":"https://frumscupper.io","revision":after["revision"],"observed_at":after["checkedAt"],
                "posts":sorted(posts,key=lambda p:p["id"])})
    print("Published dispatches",len(posts),hashlib.sha256(path.read_bytes()).hexdigest())

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=["validation","test","dispatches"])
    parser.add_argument("directory",type=Path)
    args=parser.parse_args();args.directory.mkdir(exist_ok=True,parents=True)
    if args.mode=="dispatches":dispatches(args.directory)
    else:wiki(args.directory,args.mode)
