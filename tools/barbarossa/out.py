import json
t=json.load(open('terr.json'));o=json.load(open('units.json'))
D=[("blue","Königsberg",54.68,20.55),("blue","Memel",55.70,21.15),("blue","Tilsit",55.08,21.88),("blue","Insterburg",54.63,21.80),("blue","Gumbinnen",54.59,22.20),
("blue","Suwałki",54.10,22.93),("blue","Lyck",53.82,22.36),("blue","Ostrołęka",53.08,21.57),("blue","Siedlce",52.17,22.28),("blue","Sokołów",52.40,22.25),("blue","Biała Podlaska",52.03,23.12),
("blue","Chełm",51.14,23.47),("blue","Zamość",50.72,23.25),("blue","Hrubieszów",50.80,23.89),("blue","Tomaszów",50.45,23.42),("blue","Jarosław",50.02,22.68),
("blue","Schmalleningken",55.06,22.50),("blue","Sejny",54.11,23.35),("blue","Raczki",53.98,22.78),("blue","Janów Podlaski",52.19,23.21),("blue","Włodawa",51.55,23.48),("blue","Łaszczów",50.53,23.73),("blue","Narol",50.35,23.33),
("blue","Bełz",50.385,24.00),("blue","Waręż",50.51,24.05),("blue","Lubycza",50.35,23.52),("blue","Kodeń",51.899,23.597),("blue","Pratulin",52.182,23.309),("blue","Sławatycze",51.778,23.538),("blue","Laugszargen",55.152,22.28),
("blue","Suceava",47.64,26.25),("blue","Botoșani",47.74,26.67),("blue","Iași",47.16,27.59),("blue","Bârlad",46.23,27.67),("blue","Huși",46.67,28.06),("blue","Galați",45.45,28.03),("blue","Tulcea",45.18,28.80),("blue","Warsaw",52.20,20.95),("blue","Lublin",51.23,22.60),("blue","Rzeszów",50.03,22.02),("blue","Roman",46.93,26.93),("blue","Bucharest",44.42,26.15),("blue","Ungvár",48.60,22.32),
("red","Riga",56.92,24.18),("red","Kuressaare",58.25,22.49),("red","Tallinn",59.42,24.75),("red","Shyaulyai",55.93,23.32),("red","Kovel",51.22,24.70),("red","Stanislav",48.92,24.71),("red","Chernovtsy",48.29,25.94),("red","Kaunas",54.92,24.02),("red","Pskov",57.80,28.38),("red","Leningrad",59.87,30.32),("red","Białystok",53.12,23.12),("red","Baranovichi",53.12,26.00),("red","Minsk",53.88,27.62),("red","Smolensk",54.76,32.03),("red","Vitebsk",55.17,30.22),("red","Gomel",52.42,31.02),
("red","Rovno",50.60,26.27),("red","Lvov",49.82,24.05),("red","Kiev",50.43,30.62),("red","Vinnitsa",49.22,28.50),("red","Kishinev",47.00,28.90),("red","Odessa",46.50,30.65),("red","Dnepropetrovsk",48.43,35.02),("red","Simferopol",44.97,34.10),("red","Moscow",55.72,37.65),("red","Kharkov",49.98,36.25)]
t['depots']=[{"side":s,"name":n,"pos":[a,b]} for s,n,a,b in D]
# units with no road in reach, moved to the nearest one (name: position)
import os
if os.path.exists('nudge.json'):
    N=json.load(open('nudge.json'))
    for c in o:
        if c[2] and c[2][0] in N:c[2][4:6]=N[c[2][0]]
        for u in c[3]:
            if u[0] in N:u[6:8]=N[u[0]]
t['oob']=o
# the opening orders: [order group, [[unit's label, way points, or 0 for a holding attack]]]
O=[];have={u[1] for c in o if c[0]=='blue' for u in c[3]}
for ln in open('orders.txt'):
    ln=ln.strip()
    if not ln or ln[0]=='#':continue
    if ln[0]=='@':O.append([ln[1:].strip(),[]]);continue
    u,way=[x.strip() for x in ln.split(' : ')];assert u in have,u;assert not any(u==x[0] for g in O for x in g[1]),u
    O[-1][1].append([u,0 if way=='hold' else [[float(x) for x in w.split()[-1].split(',')] for w in way.split(';')]])
# the same orders taken round lakes or over bridges by the game itself (routes.json, see the README)
if os.path.exists('routes.json'):
    W=json.load(open('routes.json'))
    for g in O:
        for x in g[1]:
            if x[1] and x[0] in W:x[1]=W[x[0]]
t['orders']=O
js="""/* Operation Barbarossa, 22 June 1941. Blue: the Axis (Germany, Romania, Slovakia, Hungary); red: the Soviet Union.
   Ground: modern outlines (Natural Earth 1:10m, public domain, simplified to ~700 m) cut along the 1939-41 German-Soviet
   line, with a ~2.5 km no-man's land; 50 km tiles (Web Mercator metres). Finland and the far north are left out.
   oob: the order of battle, orders: the opening attacks; formats at oobUnits and openingOrders in js/render.js. Built by tools/barbarossa. */
window.SCENARIO_DATA=window.SCENARIO_DATA||{};
SCENARIO_DATA.barbarossa="""+json.dumps(t,separators=(',',':'),ensure_ascii=False)+';\n'
open('../../scenarios/barbarossa.js','w').write(js);print(len(js))
