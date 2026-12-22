import csv
import json
from pathlib import Path

root = Path(__file__).resolve().parent
with (root / "companies.csv").open(encoding="utf-8-sig", newline="") as source:
    data = json.dumps(list(csv.DictReader(source)), ensure_ascii=True).replace("<", r"\u003c")

template = (root / "test.html").read_text(encoding="utf-8")
engine = (root / "engine.js").read_text(encoding="utf-8")
html = template.replace("/*ENGINE*/", engine).replace("/*DATA*/", data)

(root / "data.json").write_bytes(data.encode("utf-8"))
(root / "FileSure-Search-v5.1.html").write_bytes(html.encode("utf-8"))
