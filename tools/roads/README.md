# Road tiles

The game's road network (`roads/`) is built from Overture Maps transportation segments
(derived from OpenStreetMap, ODbL): motorway, trunk, primary and secondary roads only.

1. `pip install pyarrow shapely numpy`
2. `python3 fetch.py xmin,ymin,xmax,ymax area.parquet`: reads only the matching parts of the
   Overture release on S3 (anonymous access). Set the release in `base` at the top.
3. `python3 tiles.py area.parquet out/ [x0,y0,x1,y1]`: writes `out/index.json`, `out/d/*.bin.gz` (all major roads,
   1-degree tiles) and `out/c/*.bin.gz` (motorway, trunk and primary, 2-degree tiles). Roads are cut
   at tile edges before simplifying, so tiles built separately join up. With the optional box, only
   tiles whose centre lies inside it are written: fetch a margin around the box so edge tiles are whole.

Tiles sit on a world grid, so a new region is just more tiles: build it and merge it with
`python3 merge.py ../../roads out/`. Big regions go in strips (see `us_roads.sh`, the lower 48 in
6-degree strips). Current coverage: -5.5,41 to 11,53.6 (France, Benelux, western Germany,
Switzerland, northern Italy) and -126,24 to -66,50 (the lower 48 US states, with the border
strips of Canada and Mexico) and 16,44 to 46,62 (eastern Europe, for
Barbarossa: strips of 6 degrees, like the US).
