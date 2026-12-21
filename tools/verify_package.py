"""Validate the exported source inventory and internal planner includes."""
import ast
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
rows = json.loads((root / "manifest.json").read_text(encoding="utf8"))["files"]
paths = {row["source_path"] for row in rows}
if len(paths) != len(rows):
    raise ValueError("Duplicate destination")
for row in rows:
    path = root / row["package_path"]
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise ValueError(f"Checksum mismatch in {path}")
    if path.suffix == ".py":
        ast.parse(data)
    if path.suffix in {".xml", ".launch", ".srdf"}:
        ET.fromstring(data)
    if path.suffix in {".cpp", ".h"}:
        for ref in re.findall(r'#include\s*[<"](ompl/geometric/planners/informedtrees/[^>"]+)', data.decode()):
            if ref.split("/")[-1].startswith(("ABCITC", "FITstar")) or "/abcitcstar/" in ref or "/fitstar/" in ref:
                if "ompl/src/" + ref not in paths:
                    raise ValueError(f"Missing {ref} included by {path}")
print(f"Verified {len(rows)} source files")

