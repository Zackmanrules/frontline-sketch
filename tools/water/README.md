# Lake tiles

The game's lakes (`water/`) come from Overture Maps base/water (derived from OpenStreetMap, ODbL):
lakes, reservoirs, ponds and other standing water as polygons. Rivers, streams and the sea are left out.

1. `pip install pyarrow shapely numpy`
2. `python3 fetch.py xmin,ymin,xmax,ymax area.parquet`: reads only the matching parts of the Overture release on S3.
3. `python3 tiles.py area.parquet out/ [x0,y0,x1,y1]`: drops lakes no more than ~200 m across anywhere (nothing left
   after shrinking 100 m), simplifies to ~25 m and writes 1-degree tiles plus `out/index.json`.
4. `python3 merge.py ../../water out/*` adds them to the game's `water/` folder.

`build_all.sh` does it all for the areas with road data: the lower 48 US states and western Europe. Eastern Europe
(16,44 to 46,62) was added the same way, in 6-degree strips.
