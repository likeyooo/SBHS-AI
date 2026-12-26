"""Prepare input outside the repository. No network access and no archive extraction."""
import argparse
import csv
import hashlib
import io
from pathlib import Path
import zipfile

from PIL import Image


def sources(directory, source):
    if source == "metu":
        with zipfile.ZipFile(directory / "groups.zip") as groups:
            table = io.TextIOWrapper(groups.open("crack_patches.csv"), encoding="utf-8-sig")
            for row in csv.DictReader(table):
                if row["label_conflict"] != "False" or row["exact_duplicate_of"]:
                    continue
                yield row["file"], int(row["cls"] == "Positive"), int(row["grouped_fold"]), row["md5"]
    if source == "sdnet":
        with zipfile.ZipFile(directory / "sdnet.zip") as archive:
            for key in sorted(archive.namelist()):
                if key.startswith("Walls/") and key.endswith(".jpg"):
                    original = int(Path(key).name.split("-")[0])
                    yield key, int("/Cracked/" in key), original % 5, ""
    if source == "hu":
        # A separate source. None of its labels or images enter model selection or fitting.
        with zipfile.ZipFile(directory / "hu_meta.zip") as groups:
            table = io.TextIOWrapper(groups.open("patch_labels_clean.csv"), encoding="utf-8-sig")
            for row in csv.DictReader(table):
                if row["surface_code"] == "W":
                    yield row["file"], int(row["label"] == "cracked"), -1, ""


def prepare(directory, source):
    names = list(sources(directory, source))
    digest = hashlib.sha256()
    with (directory / f"{source}.zip").open("rb") as raw:
        digest = hashlib.file_digest(raw, "sha256")
    print(source, "archive SHA-256", digest.hexdigest(), len(names), flush=True)
    with zipfile.ZipFile(directory / f"{source}.zip") as z, \
            (directory / f"{source}.gray").open("wb") as out, \
            (directory / f"{source}.csv").open("w", newline="", encoding="utf8") as table:
        writer = csv.writer(table)
        writer.writerow(["file", "label", "fold"])
        for name, label, fold, expected in names:
            data = z.read(name)
            if expected and hashlib.md5(data, usedforsecurity=False).hexdigest() != expected:
                raise ValueError(f"Fold table and picture mismatch for {name}")
            with Image.open(io.BytesIO(data)) as image:
                if image.size not in ((227, 227), (256, 256)):
                    raise ValueError(f"Unexpected size for {name}")
                gray = image.convert("L").resize((256, 256), Image.Resampling.BILINEAR)
                out.write(gray.resize((128, 128), Image.Resampling.BOX).tobytes())
            writer.writerow([name, label, fold])
    print(source, "done", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("directory", type=Path)
    cli.add_argument("source", nargs="+", choices=["metu", "sdnet", "hu"])
    args = cli.parse_args()
    for item in args.source:
        prepare(args.directory, item)
