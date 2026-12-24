import csv
import json
import re
from pathlib import Path
from textwrap import indent

# Resolve files relative to this script so the build works from any working directory.
root = Path(__file__).resolve().parent

# Read each company as a dictionary using the column names from the CSV header.
with (root / "companies.csv").open(encoding="utf-8-sig", newline="") as source:
    rows = list(csv.DictReader(source))

# Escape less-than signs so text in a record cannot close the HTML script tag.
data = json.dumps(rows, ensure_ascii=True).replace("<", r"\u003c")

# The template holds the interface. The same engine also runs directly in the Node tests.
template = (root / "test.html").read_text(encoding="utf-8")
engine = (root / "engine.js").read_text(encoding="utf-8")

# Match the marker's indentation so the embedded search logic stays readable in the built page.
html = re.sub(
    r"^([ \t]*)/\*ENGINE\*/$",
    lambda match: indent(engine.rstrip(), match.group(1)),
    template,
    flags=re.MULTILINE,
)

# Embed the records so the browser can run the search offline without fetching another file.
html = html.replace("/*DATA*/", data)

# The engine tests read the JSON. Visitors and the interface test use the standalone HTML.
(root / "data.json").write_bytes(data.encode("utf-8"))
(root / "FileSure-Search-v5.1.html").write_bytes(html.encode("utf-8"))
