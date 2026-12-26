"""Extract public places, building areas and surface alleys from an OSM PBF.

Usage: python tools/footprints/extract.py iran.osm.pbf work/osm.json.gz
Requires osmium 4.4.0. Keep this independent of the road and route packers.
"""

import gzip
import itertools
import json
import math
import re
import sys
from collections import Counter

import osmium


def local(lon, lat):
    return [round((lon - 51.434) * 90200, 2), round((35.805 - lat) * 111000, 2)]


def relevant(p):
    return 51.06 < p.lon < 51.63 and 35.54 < p.lat < 35.86


def length(value):
    # Height in metres unless OSM explicitly records feet.
    match = re.fullmatch(r"(\d+(?:[.,]\d+)?)\s*(m|ft|')?", value.strip())
    if not match:
        return 0
    return float(match[1].replace(",", ".")) * (
        0.3048 if match[2] in ("ft", "'") else 1
    )


def use(tags):
    kind = tags.get("building:use", tags.get("building"))
    if (
        kind in ("mosque", "shrine", "church", "religious")
        or tags.get("amenity") == "place_of_worship"
    ):
        return 5
    if (
        kind in ("commercial", "retail", "hotel", "office", "mall", "supermarket")
        or "shop" in tags
        or "office" in tags
    ):
        return 2
    if kind in ("industrial", "warehouse", "factory", "hangar", "workshop", "storage"):
        return 3
    if (
        kind
        in (
            "public",
            "school",
            "hospital",
            "university",
            "civic",
            "college",
            "train_station",
            "government",
            "educational",
        )
        or "amenity" in tags
        or "tourism" in tags
    ):
        return 4
    if kind in ("residential", "apartments", "house", "detached", "villa", "terrace"):
        return 1
    return 0


def label(tags, category):
    if category not in (2, 4, 5) or tags.get("access") == "private":
        return ""
    name = tags.get("name:fa") or tags.get("name") or ""
    name = " ".join(name.split())
    if not 2 <= len(name) <= 64 or not any(c.isalpha() for c in name):
        return ""
    return name


def lanes(way, tags):
    if (
        tags.get("access") in ("private", "no", "customers", "permissive")
        or tags.get("motor_vehicle") in ("private", "no")
        or tags.get("service")
        in ("driveway", "parking_aisle", "drive-through", "emergency_access")
        or tags.get("area") == "yes"
        or tags.get("covered") == "yes"
        or tags.get("tunnel", "no") != "no"
        or tags.get("bridge", "no") != "no"
        or tags.get("layer", "0") != "0"
    ):
        return
    name = tags.get("name:fa") or tags.get("name") or ""
    oneway = tags.get("oneway", "no")
    points = [(round(x), round(z)) for x, z in (local(n.lon, n.lat) for n in way.nodes)]
    if oneway == "-1":
        points.reverse()
    width = min(6, max(3, round(length(tags.get("width", "")) or 4)))
    for p, q in itertools.pairwise(points):
        n = math.ceil(math.dist(p, q) / 120)
        start = p
        for k in range(1, n + 1):
            end = tuple(round(a + (b - a) * k / n) for a, b in zip(p, q))
            if start != end:
                yield [
                    *start,
                    *end,
                    width,
                    name,
                    int(oneway in ("yes", "true", "-1", "1")),
                ]
            start = end


def extract(pbf, out):
    keys = ("building", "landuse", "leisure", "natural", "amenity")
    source = (
        osmium.FileProcessor(pbf)
        .with_locations()
        .with_areas(osmium.filter.KeyFilter(*keys))
        .with_filter(
            osmium.filter.KeyFilter(*keys, "highway", "shop", "tourism", "office")
        )
    )
    counts = Counter()
    with gzip.open(out, "wt", encoding="utf-8", compresslevel=2) as dest:

        def save(kind, row):
            dest.write(
                json.dumps([kind, row], ensure_ascii=False, separators=(",", ":"))
                + "\n"
            )
            counts[kind] += 1

        for obj in source:
            t = obj.tags
            if obj.is_node():
                if relevant(obj) and (
                    "shop" in t or "amenity" in t or "tourism" in t or "office" in t
                ):
                    category = use(t)
                    name = label(t, category)
                    if name:
                        save("places", [*local(obj.lon, obj.lat), category, name])
            elif obj.is_way():
                if (
                    t.get("highway") == "service"
                    and len(obj.nodes) > 1
                    and all(n.location.valid() for n in obj.nodes)
                    and relevant(obj.nodes[0])
                ):
                    for row in lanes(obj, t):
                        save("lanes", row)
            elif obj.is_area():
                building = t.get("building")
                if building:
                    if (
                        building
                        in (
                            "no",
                            "roof",
                            "carport",
                            "construction",
                            "ruins",
                            "shed",
                            "greenhouse",
                            "garages",
                            "garage",
                            "hut",
                            "kiosk",
                            "container",
                        )
                        or t.get("location") == "underground"
                        or t.get("building:part") == "yes"
                        or t.get("tunnel", "no") != "no"
                        or t.get("layer", "0").startswith("-")
                    ):
                        continue
                    category = use(t)
                    name = label(t, category)
                    h = length(t.get("height", ""))
                    levels = length(t.get("building:levels", ""))
                    height = (
                        round(h * 10)
                        if 2.5 <= h <= 500
                        else -round(levels)
                        if 1 <= levels <= 100
                        else 0
                    )
                elif not (
                    t.get("landuse")
                    in (
                        "cemetery",
                        "military",
                        "forest",
                        "orchard",
                        "grass",
                        "recreation_ground",
                        "farmland",
                    )
                    or t.get("leisure")
                    in ("pitch", "garden", "park", "playground", "stadium")
                    or t.get("natural") in ("wood", "water", "scrub", "grassland")
                    or t.get("amenity")
                    in ("parking", "grave_yard", "school", "university", "hospital")
                ):
                    continue
                for part, outer in enumerate(obj.outer_rings()):
                    if not relevant(outer[0]):
                        continue
                    rings = [
                        [local(n.lon, n.lat) for n in r]
                        for r in [outer, *obj.inner_rings(outer)]
                    ]
                    if building:
                        # Osmium area IDs distinguish OSM relations from ways.
                        if part >= 1024:
                            raise ValueError("too many outer rings")
                        save(
                            "lots",
                            [
                                10_000_000_000 + obj.id * 1024 + part,
                                height,
                                category,
                                name,
                                rings,
                            ],
                        )
                    else:
                        save("open", rings)
    print(dict(counts))


if __name__ == "__main__":
    extract(*sys.argv[1:])
