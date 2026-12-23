"""Build a flat static archive or verify the original five M3 assets. Python 3.10+."""

import argparse
import hashlib
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
NAMES = ("data.js", "explorer.js", "icon.svg", "index.html", "style.css")


def read_site():
    files = {}
    for name in NAMES:
        path = PUBLIC / name
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Missing or indirect asset: {name}")
        files[name] = path.read_bytes()
    return files


def verify_m3(files):
    known = (ROOT / "M3.sha256").read_text(encoding="ascii").splitlines()
    actual = [f"{hashlib.sha256(files[name]).hexdigest()}  public/{name}" for name in NAMES]
    if actual != known:
        raise ValueError("Local files differ from the M3 manifest.")
    print("All five static files match M3.sha256.")


def compare(archive, files):
    with zipfile.ZipFile(archive) as z:
        if sorted(z.namelist()) != list(NAMES):
            raise ValueError("Expected exactly five root files in the ZIP.")
        for name in NAMES:
            if z.getinfo(name).file_size != len(files[name]) or z.read(name) != files[name]:
                raise ValueError(f"File differs in ZIP: {name}")
    print(f"Verified all five assets in {archive.name}.")


def build(files):
    output = ROOT / "dist" / "EarthShift-Explorer.zip"
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        archive = Path(tmp) / output.name
        with zipfile.ZipFile(archive, "w") as z:
            for name in NAMES:
                entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                z.writestr(entry, files[name], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        compare(archive, files)
        archive.replace(output)
    print(f"Wrote {output.relative_to(ROOT)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-m3", action="store_true", help="Check pinned files without building")
    parser.add_argument("--compare", type=Path, metavar="ZIP", help="Compare an existing ZIP with public/")
    args = parser.parse_args()
    try:
        files = read_site()
        if args.verify_m3:
            verify_m3(files)
        if args.compare:
            compare(args.compare, files)
        elif not args.verify_m3:
            build(files)
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
