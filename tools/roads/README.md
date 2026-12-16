# Road tiles

The game's road network (`roads/`) is built from Overture Maps transportation segments
(derived from OpenStreetMap, ODbL): motorway, trunk, primary and secondary roads only.

1. `pip install pyarrow shapely numpy`
2. `python3 fetch.py xmin,ymin,xmax,ymax area.parquet`: reads only the matching parts of the
   Overture release on S3 (anonymous access). Set the release in `base` at the top.
3. `python3 tiles.py area.parquet out/`: writes `out/index.json`, `out/d/*.bin.gz` (all major roads,
   1-degree tiles) and `out/c/*.bin.gz` (motorway, trunk and primary, 2-degree tiles).

Tiles sit on a world grid, so a new region is just more tiles: build it and merge its `d/`, `c/`
and the tile lists in `index.json` into `roads/`. Current coverage: -5.5,41 to 11,53.6
(France, Benelux, western Germany, Switzerland, northern Italy).
