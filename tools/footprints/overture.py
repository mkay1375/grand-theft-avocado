"""Download only candidate Tehran row groups and columns from Overture GeoParquet."""

import hashlib
import json
import struct
import subprocess
import sys
from pathlib import Path

import pyarrow.parquet as pq

ROOT = Path(sys.argv[1])
ROOT.mkdir(parents=True, exist_ok=True)
RELEASE = "2026-12-16.0"
BOUNDS = (51.078, 35.552, 51.612, 35.842)
ITEM = "00420"
BASE = f"https://stac.overturemaps.org/{RELEASE}/buildings/building"


def fetch(url, name, byte_range=None):
    path = ROOT / name
    if not path.exists():
        tmp = path.with_suffix(path.suffix + ".tmp")
        options = (
            ["--range", f"{byte_range[0]}-{byte_range[1] - 1}"] if byte_range else []
        )
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "3",
                "--max-time",
                "120",
                *options,
                url,
                "-o",
                str(tmp),
            ],
            check=True,
        )
        if byte_range:
            assert tmp.stat().st_size == byte_range[1] - byte_range[0]
        tmp.replace(path)
    return path.read_bytes()


def intersects(bounds):
    w, s, e, n = BOUNDS
    return bounds[0] <= e and bounds[1] <= n and bounds[2] >= w and bounds[3] >= s


def metadata():
    collection = json.loads(fetch(BASE + "/collection.json", "collection.json"))
    assert collection["license"] == "ODbL-1.0"
    boxes = collection["extent"]["spatial"]["bbox"][1:]
    assert [i for i, b in enumerate(boxes) if intersects(b)] == [int(ITEM)]
    item = json.loads(fetch(f"{BASE}/{ITEM}/{ITEM}.json", "item.json"))
    assert item["bbox"] == boxes[int(ITEM)]
    asset = item["assets"]["aws"]
    sz = asset["file:size"]
    url = asset["href"]
    tail = fetch(url, "footer", (sz - 65536, sz))
    assert tail.endswith(b"PAR1")
    needed = struct.unpack("<I", tail[-8:-4])[0] + 8
    if needed > len(tail):
        tail = fetch(url, "prefix", (sz - needed, sz - len(tail))) + tail
    sparse = ROOT / "sparse.parquet"
    with sparse.open("wb") as out:
        out.write(b"PAR1")
        out.seek(sz - len(tail))
        out.write(tail)
    return pq.read_metadata(sparse), url, sparse


def groups(m):
    for i in range(m.num_row_groups):
        g = m.row_group(i)
        cols = {g.column(k).path_in_schema: g.column(k) for k in range(g.num_columns)}
        box = [
            getattr(cols["bbox." + key].statistics, key[1:])
            for key in ("xmin", "ymin", "xmax", "ymax")
        ]
        if not intersects(box):
            continue
        start = cols["id"].dictionary_page_offset or cols["id"].data_page_offset
        geom = cols["geometry"]
        end = (
            geom.dictionary_page_offset or geom.data_page_offset
        ) + geom.total_compressed_size
        print(
            i,
            [round(x, 4) for x in box],
            g.num_rows,
            round((end - start) / 1e6, 2),
            flush=True,
        )
        yield i, start, end


def acquire():
    from concurrent.futures import ThreadPoolExecutor

    m, url, p = metadata()
    chunks = list(groups(m))
    print("Total bytes requested", sum(hi - lo for _, lo, hi in chunks), flush=True)

    def download(chunk):
        i, lo, hi = chunk
        data = fetch(url, f"group-{i:03}.bin", (lo, hi))
        assert len(data) == hi - lo
        with p.open("r+b") as out:
            out.seek(lo)
            out.write(data)
        print("Fetched", i, len(data), flush=True)

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(download, chunks))
    return pq.ParquetFile(p), [i for i, _, _ in chunks]


def export(parquet, indices):
    import gzip
    from collections import Counter

    import numpy as np
    import pyarrow.compute as pc
    import shapely

    area = shapely.box(*BOUNDS)
    shapely.prepare(area)
    total = Counter()
    sources = Counter()
    seen = set()
    tmp = ROOT / "supplement.geojson.gz.tmp"
    with (
        tmp.open("wb") as out,
        gzip.GzipFile(
            filename="", fileobj=out, mode="wb", mtime=0, compresslevel=4
        ) as stream,
    ):
        for i in indices:
            t = parquet.read_row_group(
                i, columns=["id", "height", "sources", "geometry"]
            )
            total["read"] += len(t)
            geom = shapely.from_wkb(t["geometry"].to_numpy())
            mask = shapely.intersects(area, geom)
            t = t.filter(mask)
            geom = geom[mask]
            total["intersect"] += len(t)
            if not len(t):
                continue
            src = t["sources"].combine_chunks()
            assert pc.all(pc.equal(pc.list_value_length(src), 1)).as_py(), (
                "Review multiple sources"
            )
            src = pc.list_flatten(src)
            assert pc.all(pc.equal(src.field("property"), "")).as_py()
            providers = src.field("provider").to_numpy(zero_copy_only=False)
            for data, count in Counter(
                zip(
                    *[
                        src.field(f).to_pylist()
                        for f in (
                            "dataset",
                            "provider",
                            "resource",
                            "version",
                            "license",
                        )
                    ]
                )
            ).items():
                sources[" / ".join(data)] += count
                assert data in {
                    (
                        "Microsoft ML Buildings",
                        "microsoft",
                        "ml_buildings",
                        "2026-12-04",
                        "ODbL-1.0",
                    ),
                    (
                        "OpenStreetMap",
                        "osm",
                        "planet",
                        "2026-11-29T00:00:00.000Z",
                        "ODbL-1.0",
                    ),
                }, data
            total["osm_excluded"] += int(np.sum(providers == "osm"))
            mask = providers == "microsoft"
            t = t.filter(mask)
            geom = geom[mask]
            assert np.all(shapely.is_valid(geom) & ~shapely.is_empty(geom))
            types = shapely.get_type_id(geom)
            assert np.all(np.isin(types, [3, 6]))
            total["Polygon"] += int(np.sum(types == 3))
            total["MultiPolygon"] += int(np.sum(types == 6))
            total["boundary_crossers"] += int(np.sum(~shapely.covers(area, geom)))
            heights = t["height"].to_numpy()
            total["height"] += int(np.sum(np.isfinite(heights) & (heights > 0)))
            for fid, height, g in zip(
                t["id"].to_pylist(), heights, shapely.to_geojson(geom)
            ):
                assert fid and fid not in seen
                seen.add(fid)
                props = (
                    {"height": float(height)}
                    if height > 0 and np.isfinite(height)
                    else {}
                )
                prefix = json.dumps(
                    {"type": "Feature", "id": fid, "properties": props},
                    separators=(",", ":"),
                )[:-1]
                stream.write((prefix + ',"geometry":' + g + "}\n").encode("utf-8"))
            print(i, len(t), len(seen), flush=True)
    total["exported"] = len(seen)
    assert total["intersect"] == total["osm_excluded"] + total["exported"]
    output = ROOT / "supplement.geojson.gz"
    tmp.replace(output)
    report = {
        "release": RELEASE,
        "bounds": BOUNDS,
        "row_groups": indices,
        "counts": total,
        "source_counts": sources,
        "bytes": output.stat().st_size,
        "sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
    }
    (ROOT / "stats.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    export(*acquire())
