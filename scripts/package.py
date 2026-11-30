#!/usr/bin/env python3
"""Build the store upload ZIPs from the extension's readable source."""

import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "extension"
TARGETS = ("chrome", "edge", "firefox")


def package(target: str, output: Path) -> Path:
    manifest = json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))
    if target == "firefox":
        del manifest["minimum_chrome_version"]
        del manifest["background"]["service_worker"]
    else:
        del manifest["browser_specific_settings"]
        del manifest["background"]["scripts"]

    output.mkdir(parents=True, exist_ok=True)
    archive = output / f"ai-pbx-browser-{manifest['version']}-{target}.zip"
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("manifest.json", json.dumps(manifest, indent=2) + "\n")
        bundle.write(ROOT / "LICENSE", "LICENSE")
        for path in sorted(SOURCE.rglob("*")):
            if path.is_file() and path.name != "manifest.json" and all(
                not part.startswith(".") for part in path.relative_to(SOURCE).parts
            ):
                bundle.write(path, path.relative_to(SOURCE).as_posix())
    return archive


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    options = parser.parse_args()
    for target in TARGETS:
        print(package(target, options.out))


if __name__ == "__main__":
    main()
