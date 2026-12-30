#!/usr/bin/env python3
"""Install the standalone King DDD release at one static-site root."""
import argparse
import hashlib
import os
from pathlib import Path, PurePosixPath
import shutil
import sys
import tarfile
import tempfile
from urllib.request import urlopen


RELEASE = "king-ddd-brushwork-20261230-lantern-index"
ARCHIVE_URL = f"https://github.com/StevenKauwe/crabscape/releases/download/{RELEASE}/{RELEASE}.tar.gz"
ARCHIVE_SIZE = 152147192
ARCHIVE_SHA256 = "f47c16f7afda09cb5463b52486bd3e6e74a6a535b7c3919a78cfa710346ae68c"
TREE_SHA256 = "de074e08e76e87c1866be1be859d1c12f0e0f6ab622a4287c33b766b2ed94330"
FILE_COUNT = 268
TREE_SIZE = 175961718
ROOT = "king-ddd"


def file_sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as data:
        for block in iter(lambda: data.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def matches_release(root):
    if not root.is_dir() or root.is_symlink():
        return False
    # The castle's Rust worker fetches these eight parts from the standalone site.
    if not (root / "index.html").is_file() or not (root / "index.html").stat().st_size:
        return False
    for kind in ("classifier", "regressor"):
        for i in range(4):
            part = root / "vendor/engine/weights" / f"{kind}-v2-half.{i:02}.bin"
            if not part.is_file() or not 0 < part.stat().st_size <= 16 * 1024 * 1024:
                return False
    h = hashlib.sha256()
    count = size = 0
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            return False
        if path.is_dir():
            continue
        if not path.is_file():
            return False
        size += path.stat().st_size
        count += 1
        if count > FILE_COUNT or size > TREE_SIZE:
            return False
        h.update(f"{file_sha256(path)}  {path.relative_to(root).as_posix()}\n".encode())
    return (count, size, h.hexdigest()) == (FILE_COUNT, TREE_SIZE, TREE_SHA256)


def unpack_release(archive, stage):
    if archive.stat().st_size != ARCHIVE_SIZE or file_sha256(archive) != ARCHIVE_SHA256:
        raise ValueError("archive size or SHA-256 does not match the pinned release")
    seen = set()
    total = 0
    with tarfile.open(archive, mode="r:gz") as data:
        for member in data:
            path = PurePosixPath(member.name)
            if (
                not path.parts or path.parts[0] != ROOT or ".." in path.parts
                or "\\" in member.name or path in seen
            ):
                raise ValueError(f"invalid or duplicate archive path: {member.name!r}")
            seen.add(path)
            out = stage.joinpath(*path.parts)
            if member.isdir():
                out.mkdir(parents=True, exist_ok=True)
            elif member.isfile() and len(path.parts) > 1:
                total += member.size
                if total > TREE_SIZE:
                    raise ValueError("unpacked archive exceeds release size")
                out.parent.mkdir(parents=True, exist_ok=True)
                with data.extractfile(member) as source, out.open("xb") as output:
                    shutil.copyfileobj(source, output)
            else:
                raise ValueError(f"unexpected archive entry: {member.name!r}")
    if not matches_release(stage / ROOT):
        raise ValueError("unpacked files do not match the pinned release manifest")


def download_archive(path):
    loaded = 0
    with urlopen(ARCHIVE_URL, timeout=60) as source, path.open("xb") as output:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            loaded += len(block)
            if loaded > ARCHIVE_SIZE:
                raise ValueError("download exceeds pinned archive size")
            output.write(block)


def install(site_root, archive_override):
    site_root.mkdir(parents=True, exist_ok=True)
    destination = site_root / ROOT
    if destination.is_symlink() or (destination.exists() and not destination.is_dir()):
        raise ValueError(f"{destination} is not a normal directory")
    if matches_release(destination):
        print(f"{RELEASE} already verified in {destination}")
        return
    with tempfile.TemporaryDirectory(prefix=".king-ddd-install-", dir=site_root) as temp:
        stage = Path(temp)
        archive = archive_override or stage / f"{RELEASE}.tar.gz"
        if archive_override is None:
            download_archive(archive)
        unpack_release(archive, stage)
        backup = stage / "previous"
        if destination.exists():
            destination.rename(backup)
        try:
            (stage / ROOT).rename(destination)
        except OSError:
            if backup.exists():
                backup.rename(destination)
            raise
    print(f"Installed {RELEASE} in {destination}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site_root", type=Path, help="site root that will own king-ddd/")
    parser.add_argument(
        "--archive", type=Path, default=os.environ.get("KING_DDD_ARCHIVE"),
        help="local copy of the exact pinned archive (or set KING_DDD_ARCHIVE)",
    )
    args = parser.parse_args()
    try:
        install(args.site_root, args.archive)
    except (OSError, ValueError, tarfile.TarError) as error:
        print(f"King DDD installation failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
