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

# River tiles

`rivers/` holds the rivers and canals at least 100 m wide, in the same format (js/rivers.js: crossing one takes time).

1. `python3 rivers.py xmin,ymin,xmax,ymax area.parquet` for each area (the game has -126,24,-66,51; -6,39,12,54; 16,41,48,63)
2. `python3 river_tiles.py ../../rivers a.parquet b.parquet ...`: joins them, drops what is narrower than 100 m, and
   writes the tiles and `index.json`. Stopped part way, it goes on where it was; empty the folder for a fresh build.
