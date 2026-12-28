#!/usr/bin/env python3
"""Extract the preliminary map polygons, not the statistical crosswalk."""
import argparse
import json
import re
from pathlib import Path
from urllib.request import urlopen

SOURCE = "https://www.oslo.kommune.no/statistikk/slik-regner-du-om-statistikk-til-de-nye-bydelene/"
EXPECTED = {f"{i:02}" for i in range(1, 9)} | {"99"}

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--html", type=Path, help="Saved copy of the municipality's source page")
args = parser.parse_args()
html = args.html.read_text() if args.html else urlopen(SOURCE, timeout=30).read().decode()
matches = []
for contents in re.findall(r'<script\b[^>]*\bid="chart-[^"]+-config"[^>]*>(.*?)</script>', html, re.S):
    config = json.loads(contents)
    features = config.get("chart", {}).get("map", {}).get("features", [])
    shapes = [f for f in features if f.get("properties", {}).get("kode") in EXPECTED]
    if len(shapes) == len(EXPECTED) and {f["properties"]["kode"] for f in shapes} == EXPECTED:
        matches.append(shapes)
if len(matches) != 1:
    raise SystemExit("Expected one city map with eight future bydeler and Marka.")

data = {"type": "FeatureCollection", "features": []}
for shape in sorted(matches[0], key=lambda row: row["properties"]["kode"]):
    code, name = (shape["properties"][k] for k in ("kode", "navn"))
    geometry = shape["geometry"]
    if geometry["type"] not in ("Polygon", "MultiPolygon"):
        raise SystemExit(f"Unexpected geometry for {code}")
    data["features"].append({"type": "Feature", "properties": {
        "code": code, "name": name.removeprefix(f"{code} ")
    }, "geometry": geometry})
path = Path(__file__).resolve().parents[1] / "app/src/data/oslo-2028.json"
path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
