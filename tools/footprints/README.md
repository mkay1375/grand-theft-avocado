# Tehran building data

The game serves the complete [derived data](../../public/footprints) from the same origin as the road tiles. Normal builds use those files directly. There are no access tokens or calls to map providers during play.

## Sources and licence

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://docs.overturemaps.org/attribution/#buildings) and [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints). This combined database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

- [Geofabrik Iran, 2026-12-25](https://download.geofabrik.de/asia/iran.html) supplies building ways and multipolygons, tagged heights, building uses, named public places, service roads and open spaces. The PBF MD5 is `02fa685e8638e3f3aa50094fe836ef5f`.
- [Overture buildings 2026-12-16.0](https://stac.overturemaps.org/2026-12-16.0/buildings/building/collection.json) supplies Microsoft ML Buildings dated 2026-12-04. The extractor checks the licence, provider and schema, and selects Microsoft polygons intersecting the playable extent. These outlines are estimates from imagery. They provide no heights here. The pinned supplement contains 388,853 features.
- The existing game streets and the [50 featured sites](../../src/mappedIcons.ts) determine clearance and orientation. Repack after changing them. Sites are modelled at game scale. Some represent one hall or wing within a larger complex.

## Rebuild

Run from the repository root with Node 24, curl and Python 3.14. Keep the PBF and the Overture cache outside the game. The upstream publishers retire old snapshots. For an exact rebuild, retain a local copy of the inputs. When updating the release, use a fresh cache and check the STAC item, source fields, licence and version in `overture.py`.

```sh
work=$(mktemp -d)
python3 -m venv "$work/env"
. "$work/env/bin/activate"
python -m pip install osmium==4.4.0 numpy==2.5.5 shapely==2.2.0 pyarrow==27.0.0
curl --fail --location https://download.geofabrik.de/asia/iran/iran-261225.osm.pbf -o "$work/iran.osm.pbf"
python -B tools/footprints/extract.py "$work/iran.osm.pbf" "$work/osm.json.gz"
python -B tools/footprints/overture.py "$work/ms"
python -B tools/footprints/pack.py "$work/osm.json.gz" "$work/ms/supplement.geojson.gz"
node tools/footprints.mjs
node tools/icons.mjs
node tools/tehranDrive.mjs
```

The optional supplement is gzipped, newline-delimited GeoJSON with WGS84 polygons or multipolygons and stable feature IDs. Omitting it produces an OSM-only build for development. The distribution tests expect the combined dataset. The packer uses four worker processes by default. Pass `--workers 1` on memory-constrained machines.

## Selection and accuracy

The local projection matches [the road importer](../osm.mjs). X is east of 51.434° E at 90,200 metres per degree. Z is south of 35.805° N at 111,000 metres per degree. A 400 m margin allows comparisons across page boundaries. OSM takes priority over overlapping detections. The packer clips outlines to leave room for the game's widened streets, service lanes and featured sites. It retains the largest usable part, skips fragments under 16 m² or 40% of the original area, and limits diagonals to 359 m. Small near-rectangles covering at least 98.2% of their rotated box can use a box if there are no courtyards or conflicts. The other 254,332 buildings retain simplified polygon outlines. A mapped name comes from the building or a public point within it. Shop types, entrances, façades and roof equipment are artistic interpretations.

In sparse blocks, unoccupied ground can still receive game scenery. A 10 m mask protects mapped open areas against generated building centres. Public service lanes include dead ends and omit private access, driveways, parking aisles, bridges and tunnels. The existing routing graph and its checkpoints stay intact.

## Decoding

Each `i_j.bin` is a gzip stream containing UTF-8 JSON `[i, j, buildings, lanes, open]`. The page owns a 2 km square indexed by floor division of the final centre (or road midpoint). [The version index](../../src/footprintIndex.json) maps `i * 1000 + j` to the first 16 hex digits of each compressed file's SHA-256 digest. The map, rendering and physics share [one decoder](../../src/footprintData.ts).

A building row stores ID, centre X and Z, width, depth, rotation, height, use and optional rings and name. Distances are decimetres. The angle is in ten-thousandths of a radian from east towards north. A positive height is in decimetres, a negative value is a storey count at 3.45 m per floor, and zero selects the district estimate. Use codes 0–5 mean unknown, home, commercial, industrial, public and religious. Each ring stores alternating X and Z offsets from the centre without a closing vertex. The exterior has positive signed area, holes have negative area. A missing or null shape selects the oriented box.

OSM IDs use 10 billion plus the Osmium area ID times 1,024 plus the outer ring index. Microsoft IDs use 100 trillion plus the first 48 bits of SHA-256 over the Overture ID, slash and polygon index. The packer rejects duplicate IDs. Named sites have a separate registry. The existing procedural IDs remain reserved even where a mapped lot replaces the old scenery.

Lane rows use the street format in metres. The open-space bitmask is base64 with the least significant bit first. Within a page its index is local 10 m column times 200 plus row.
