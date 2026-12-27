# Barbarossa scenario

Builds `scenarios/barbarossa.js`. In this folder, with shapely installed and two Natural Earth 1:10m files (public
domain, from github.com/nvkelso/natural-earth-vector, `geojson/`): `ne_10m_admin_0_countries` as `ne0.json`,
`ne_10m_admin_1_states_provinces` as `ne1.json`:

1. `python3 terr.py`: the ground each side holds (`terr.json`, `terr.pkl`)
2. `python3 units.py`: `oob.txt` to `units.json`, with a check that every unit stands on its own side's ground
3. `python3 out.py`: both, plus the depots, into the scenario file

Edit `oob.txt` to change units: one corps a line, each unit with its number, type and position; `F` puts it on the border.
`orders.txt` holds the opening orders used by the second Barbarossa scenario, by order group, with towns as way points.
`routes.json` is those orders after the game's own water routing (`routeOrderOverWater`, run in the page once per order):
after changing an order, remove its line there or run it again.
Strengths by nation and kind are at the top of `units.py`.
`nudge.json` moves units that had no road within reach to the nearest one; depots are listed in `out.py`.

The order of battle was written mostly from memory and only partly checked against published ones: expect some errors in
the corps assignments, and positions that are approximate.
