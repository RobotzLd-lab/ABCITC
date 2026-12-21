#!/usr/bin/env python3
"""Export the classified files to a NEW directory using their original paths."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True, help='New, nonexistent directory')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    rows = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))['files']
    output = args.output.resolve()
    if output.exists():
        parser.error('Output already exists; choose a new directory. No files were overwritten.')
    for row in rows:
        relative = Path(row['source_path'])
        package = Path(row['package_path'])
        if relative.is_absolute() or '..' in relative.parts or package.is_absolute() or '..' in package.parts:
            parser.error('Invalid manifest path')
        source = root / package
        if hashlib.sha256(source.read_bytes()).hexdigest() != row['sha256']:
            parser.error('Checksum mismatch: ' + str(package))
    output.mkdir(parents=True, exist_ok=False)
    for row in rows:
        target = output / row['source_path']
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(root / row['package_path'], target)
        if target.suffix == '.sh':
            target.chmod(0o755)
    print('Exported', len(rows), 'files to', output)

if __name__ == '__main__':
    main()
