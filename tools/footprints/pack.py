"""Build 2 km scenery tiles. Run from the project root, see README."""

import argparse
import json
import math
import subprocess
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from gzip import compress
from gzip import open as gzopen
from hashlib import sha256
from pathlib import Path

import numpy as np
import shapely as geo
from extract import local

SPAN = 2000
MARGIN = 400
ML_START = 100_000_000_000_000
OUT = Path("public/footprints")


def page(x, z):
    return math.floor(x / SPAN), math.floor(z / SPAN)


def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def covered(box, pad=MARGIN):
    a, b = page(box[0] - pad, box[1] - pad)
    c, d = page(box[2] + pad, box[3] + pad)
    for i in range(a, c + 1):
        for j in range(b, d + 1):
            yield i, j


def bounds(points):
    x, z = zip(*points)
    return min(x), min(z), max(x), max(z)


def owner(box):
    return page((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)


def valid_poly(rings):
    poly = geo.Polygon(rings[0], rings[1:])
    if not poly.is_valid:
        poly = poly.buffer(0)
    return largest(poly)


def largest(poly):
    if poly.geom_type != "Polygon":
        poly = max(
            (p for p in geo.get_parts(poly) if p.geom_type == "Polygon"),
            key=lambda p: p.area,
            default=geo.Polygon(),
        )
    return poly


def icon_bounds(o):
    x, z, a = o["x"], o["z"], o["a"]
    c, s = math.cos(a), math.sin(a)
    return [
        (x + i * c - j * s, z - i * s - j * c)
        for i, j in (
            (-o["w"] / 2, -o["d"] / 2),
            (o["w"] / 2, -o["d"] / 2),
            (o["w"] / 2, o["d"] / 2),
            (-o["w"] / 2, o["d"] / 2),
        )
    ]


def sources(osm, supplement):
    spec = json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                (
                    'import { playable } from "./src/atlas.ts";'
                    'import { mappedIcons } from "./src/mappedIcons.ts";'
                    "console.log(JSON.stringify([[...playable], mappedIcons]))"
                ),
            ]
        )
    )
    pages = {
        (round(k / 1000), k - 1000 * round(k / 1000)): defaultdict(list)
        for k in spec[0]
    }
    for o in spec[1]:
        # Keep the original Mehrabad site reservation, including the forecourt
        # now occupied by the footbridge stairs outside the shorter terminal.
        if o["mapId"] == 2_000_000_020:
            o["d"] = 84
        ring = icon_bounds(o)
        for key in covered(bounds(ring)):
            if key in pages:
                pages[key]["icons"].append(ring)

    def index(kind, row, box, pad=MARGIN):
        for key in covered(box, pad):
            if key in pages:
                pages[key][kind].append(row)

    def road(row):
        x, z, u, v = row[:4]
        index("roads", row[:5], (min(x, u), min(z, v), max(x, u), max(z, v)))

    for row in json.loads(Path("public/roads.json").read_bytes()):
        road(row)
    for file in [
        Path("public/north.json"),
        *[Path(f"public/tehran/{i}_{j}.json") for i, j in pages],
    ]:
        data = json.loads(file.read_bytes())
        for row in data["roads"]:
            road(row)

    with gzopen(osm) as stream:
        for line in stream:
            kind, row = json.loads(line)
            if kind == "lots":
                index(kind, row, bounds(row[4][0]))
            elif kind == "open":
                index(kind, row, bounds(row[0]), 0)
            elif kind == "places":
                x, z = row[:2]
                index(kind, row, (x, z, x, z))
            else:
                x, z, u, v = row[:4]
                if page(x, z) in pages and page(u, v) in pages:
                    index(kind, row, (min(x, u), min(z, v), max(x, u), max(z, v)))

    if supplement:
        with gzopen(supplement) as stream:
            for line in stream:
                feature = json.loads(line)
                geometry = feature["geometry"]
                parts = geometry["coordinates"]
                if geometry["type"] == "Polygon":
                    parts = [parts]
                for part, rings in enumerate(parts):
                    rings = [[local(*p[:2]) for p in r] for r in rings]
                    key = owner(bounds(rings[0]))
                    if key not in pages:
                        continue
                    oid = str(feature.get("id") or feature["properties"]["id"])
                    ident = ML_START + int.from_bytes(
                        sha256(f"{oid}/{part}".encode()).digest()[:6]
                    )
                    h = feature["properties"].get("height") or 0
                    pages[key]["ml"].append(
                        [ident, round(h * 10) if 2.5 <= h <= 500 else 0, 0, "", rings]
                    )
    return pages


def open_cells(key, rings):
    # Bit set at a 10 m sample inside a recorded open space. These locations
    # must not get fictional infill even when there are few mapped buildings.
    i, j = key
    grid = np.zeros((200, 200), dtype=bool)
    for coords in rings:
        p = valid_poly(coords)
        if p.area < 60:
            continue
        left, top, right, bottom = p.bounds
        x = np.arange(
            max(0, int((left - i * SPAN) // 10)),
            min(200, int((right - i * SPAN) // 10) + 1),
        )
        z = np.arange(
            max(0, int((top - j * SPAN) // 10)),
            min(200, int((bottom - j * SPAN) // 10) + 1),
        )
        grid[np.ix_(x, z)] |= geo.contains_xy(
            p, i * SPAN + x[:, None] * 10 + 5, j * SPAN + z * 10 + 5
        )
    import base64

    return base64.b64encode(np.packbits(grid, bitorder="little")).decode()


def encode(poly, row, road, places, point_tree, blocked):
    ident, height, category, name = row[:4]
    box = poly.minimum_rotated_rectangle
    if box.geom_type != "Polygon":
        return
    p, q, r, *_ = box.exterior.coords
    w, d = math.dist(p, q), math.dist(q, r)
    if min(w, d) < 2.8 or math.hypot(w, d) > 359:
        return
    x, z = (p[0] + r[0]) / 2, (p[1] + r[1]) / 2
    a = math.atan2(p[1] - q[1], q[0] - p[0])
    if road is not None:
        # Aim local +X at the closest street, whichever edge that is.
        target = geo.shortest_line(geo.Point(x, z), road).coords[-1]
        turns = round((math.atan2(z - target[1], target[0] - x) - a) / (math.pi / 2))
        a += turns * math.pi / 2
        if turns % 2:
            w, d = d, w
    if not name and point_tree is not None:
        ids = point_tree.query(poly, predicate="covers")
        if len(ids):
            # Retain a single named public tenant. No nearest-neighbour
            # extrapolation across a road or onto an unrelated house.
            n = min(ids, key=lambda k: math.dist(places[k][:2], (x, z)))
            category, name = places[n][2:]
    cx, cz = round(x * 10), round(z * 10)
    result = [
        ident,
        cx,
        cz,
        round(w * 10),
        round(d * 10),
        round(a * 10000),
        height,
        category,
    ]
    shape = None
    # Even a near-rectangle must retain its outline beside a street or
    # landmark if its enclosing box would penetrate the clearance zone.
    if (
        poly.interiors
        or poly.area < box.area * 0.982
        or max(w, d) > 32
        or min(w, d) < 6
        or len(blocked.query(box, predicate="intersects"))
    ):
        # Decimetre offsets from the same rounded centre used by the game.
        poly = geo.orient_polygons(poly)
        shape = [
            [
                n
                for u, v in list(ring.coords)[:-1]
                for n in (round(u * 10) - cx, round(v * 10) - cz)
            ]
            for ring in [poly.exterior, *poly.interiors]
        ]
    if name or shape:
        result.append(shape)
    if name:
        result.append(name)
    return result


def build(job):
    key, data = job
    icons = [geo.Polygon(r).buffer(1) for r in data["icons"]]
    lanes = {}
    for road in data["lanes"]:
        p, q = tuple(road[:2]), tuple(road[2:4])
        if any(
            geo.LineString([p, q]).distance(poly) <= road[4] * 0.61 for poly in icons
        ):
            continue
        lanes.setdefault(tuple(sorted((p, q))), road)
    road_rows = data["roads"] + list(lanes.values())
    road_lines = [geo.LineString((r[:2], r[2:4])) for r in road_rows]
    # Cover padded asphalt ends plus clearance for rounding and shop trim.
    surfaces = [
        line.buffer(r[4] * 0.61 + 0.6, quad_segs=4)
        for line, r in zip(road_lines, road_rows)
    ]
    obstacles = surfaces + icons
    blocked = geo.STRtree(obstacles)
    streets = geo.STRtree(road_lines)
    places = data["places"]
    point_tree = geo.STRtree([geo.Point(p[:2]) for p in places]) if places else None
    records = data["lots"]
    buildings = [valid_poly(o[4]) for o in records]
    osm = geo.STRtree(buildings)
    rows = []
    for n, row in enumerate(records + data["ml"]):
        if owner(bounds(row[4][0])) != key:
            continue
        is_ml = n >= len(records)
        poly = valid_poly(row[4]) if is_ml else buildings[n]
        if poly.area < 16:
            continue
        # OSM multipolygons can repeat a tagged outer way. Prefer a
        # relation with courtyard rings, then the more informative record.
        duplicate = False
        for other in osm.query(poly, predicate="intersects"):
            if n == other:
                continue
            b = buildings[other]
            overlap = poly.intersection(b).area
            if overlap < 1:
                continue
            if is_ml:
                if overlap > poly.area * 0.12:
                    duplicate = True
                    break
                poly = largest(poly.difference(b))
            elif overlap > 0.65 * min(poly.area, b.area):

                def rank(k):
                    e = records[k]
                    return (
                        (e[0] - 10_000_000_000) // 1024 % 2,
                        bool(e[3]),
                        bool(e[1]),
                        buildings[k].area,
                        -e[0],
                    )

                if rank(other) > rank(n):
                    duplicate = True
                    break
        if duplicate or poly.is_empty:
            continue
        old_area = poly.area
        conflicts = blocked.query(poly, predicate="intersects")
        if len(conflicts):
            poly = largest(
                poly.difference(geo.union_all([obstacles[k] for k in conflicts]))
            )
        if poly.area < max(16, old_area * 0.40):
            continue
        poly = largest(geo.set_precision(poly.simplify(0.20), 0.1))
        if poly.area < 16:
            continue
        nearest = streets.nearest(poly.centroid)
        record = encode(
            poly,
            row,
            road_lines[nearest] if nearest is not None else None,
            places,
            point_tree,
            blocked,
        )
        if record:
            rows.append(record)
    owned = [
        r for r in lanes.values() if page((r[0] + r[2]) / 2, (r[1] + r[3]) / 2) == key
    ]
    return key, rows, owned, open_cells(key, data["open"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("osm")
    parser.add_argument("supplement", nargs="?")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    pages = sources(args.osm, args.supplement)
    print("Packing", len(pages), "pages", flush=True)
    # Clipping can move the final centre into the next page. Reassign once.
    groups = defaultdict(list)
    layers = {}
    counts = Counter()
    ids = set()
    with ProcessPoolExecutor(args.workers) as pool:
        for key, lots, lanes, mask in pool.map(build, pages.items()):
            counts["lanes"] += len(lanes)
            layers[key] = [lanes, mask]
            for row in lots:
                k = page(row[1] / 10, row[2] / 10)
                if k not in pages:
                    continue
                if row[0] in ids:
                    raise ValueError(f"duplicate id {row[0]}")
                ids.add(row[0])
                groups[k].append(row)
                counts["overture" if row[0] >= ML_START else "osm"] += 1
                counts[
                    "height" if row[6] > 0 else "levels" if row[6] < 0 else "estimated"
                ] += 1
                counts["named"] += int(len(row) > 9)
                counts["polygons"] += int(len(row) > 8 and bool(row[8]))
    if not counts["osm"] or (args.supplement and not counts["overture"]):
        raise ValueError("empty input layer")
    OUT.mkdir(parents=True, exist_ok=True)
    index = {}
    for i, j in sorted(pages):
        rows = sorted(groups[i, j])
        data = compress(packed([i, j, rows, *layers[i, j]]), compresslevel=7, mtime=0)
        (OUT / f"{i}_{j}.bin").write_bytes(data)
        index[i * 1000 + j] = sha256(data).hexdigest()[:16]
    Path("src/footprintIndex.json").write_text(json.dumps(index, indent=2) + "\n")
    print(dict(counts))


if __name__ == "__main__":
    main()
