"""Barbarossa ground, 22 June 1941. Modern outlines (Natural Earth 1:10m, public domain) cut along the 1939-41 German-Soviet line."""
import json,math
from shapely.geometry import shape,Polygon,MultiPolygon,box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
R=6378137.0
merc=lambda lon,lat:(R*math.radians(lon),R*math.log(math.tan(math.pi/4+math.radians(lat)/2)))
def tm(g):
    if g.geom_type=='Polygon':return Polygon([merc(*c[:2]) for c in g.exterior.coords],[[merc(*c[:2]) for c in r.coords] for r in g.interiors])
    return MultiPolygon([tm(p) for p in g.geoms])
P=lambda pts:Polygon([(b,a) for a,b in pts]).buffer(0)
A=[f for f in json.load(open('ne1.json'))['features'] if f['geometry']];C=[f for f in json.load(open('ne0.json'))['features']]
clip=box(18.5,43.5,45.5,61.2)
ctry=lambda n:unary_union([shape(f['geometry']).buffer(0) for f in C if f['properties']['ADM0_A3']==n]).intersection(clip)
adm=lambda c,n:unary_union([shape(f['geometry']).buffer(0) for f in A if f['properties']['adm0_a3'] in c and f['properties']['name']==n]).buffer(.0005)
LTU,LVA,EST,BLR,UKR,MDA,RUS,POL,SVK,HUN,ROU=[ctry(x) for x in['LTU','LVA','EST','BLR','UKR','MDA','RUS','POL','SVK','HUN','ROU']]
kal=adm(['RUS'],'Kaliningrad');zak=adm(['UKR'],'Transcarpathia')
memel=P([(56,20.8),(55.885,21.0),(55.872,21.10),(55.82,21.23),(55.72,21.34),(55.62,21.47),(55.50,21.56),(55.36,21.64),(55.27,21.85),(55.215,22.10),(55.16,22.30),(55.10,22.60),(55.0,22.6),(54.9,22.0),(54.9,20.5)]).intersection(LTU)
p1=P([(53.96,23.60),(53.955,23.50),(53.93,23.30),(53.92,23.05),(53.94,22.88),(53.90,22.75),(53.78,22.62),(53.67,22.47),(53.60,22.25),(53.52,22.02),(53.50,21.86),(53.38,21.84),(53.24,21.87),(53.17,21.74),(53.09,21.60),(52.98,21.75),(52.85,21.93),(52.75,22.02),(52.68,22.12),(52.655,22.28),(52.61,22.42),(52.52,22.52),(52.42,22.62),(52.375,22.80),(52.335,23.03),(52.28,23.15),(52.2,23.4),(52.2,26),(54,26)])
p2=P([(50.33,24.2),(50.325,23.75),(50.32,23.45),(50.31,23.20),(50.30,22.95),(50.26,22.75),(50.215,22.58),(50.10,22.64),(50.02,22.71),(49.93,22.84),(49.83,22.83),(49.785,22.76),(49.82,22.55),(49.825,22.40),(49.80,22.25),(49.70,22.24),(49.62,22.28),(49.565,22.22),(49.48,22.33),(49.38,22.45),(49.22,22.58),(49.10,22.75),(48.98,22.88),(48.9,24)])
p3=P([(50.75,23.9),(50.62,24.09),(50.50,24.24),(50.385,24.23),(50.34,24.10),(50.325,23.75),(50.32,23.45),(50.6,23.3)])
polR=POL.intersection(p1.union(p2));belz=UKR.intersection(p3)
red0=unary_union([LTU.difference(memel),LVA,EST,BLR,UKR.difference(zak).difference(belz),MDA,RUS.difference(kal),polR]).buffer(.0004)
blue0=unary_union([POL.difference(polR),SVK,HUN,ROU,kal,memel,zak,belz]).buffer(.0004).difference(red0)
red0,blue0=tm(red0).buffer(0),tm(blue0).buffer(0)
big=lambda g,a:MultiPolygon([p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>a])
th=unary_union([red0,blue0]).buffer(300).buffer(-300).simplify(700,preserve_topology=True).buffer(0);th=big(th,1.2e8)
W=2000
red=big(th.intersection(red0.buffer(12000)).difference(blue0.buffer(W)).buffer(0),2e7)
blue=big(th.intersection(blue0.buffer(12000)).difference(red0.buffer(W)).buffer(0),2e7)
def mp(g):
    o=[]
    for p in getattr(g,'geoms',[g]):
        if p.geom_type!='Polygon' or p.area<1:continue
        p=orient(p,1.0);o.append([[[round(x),round(y)] for x,y in r.coords] for r in [p.exterior,*p.interiors]])
    return o
T=50000
def tiles(g):
    a,b,c,d=g.bounds;out={}
    for i in range(math.floor(a/T),math.floor(c/T)+1):
        for j in range(math.floor(b/T),math.floor(d/T)+1):
            x=g.intersection(box(i*T,j*T,(i+1)*T,(j+1)*T))
            if x.is_empty:continue
            m=mp(unary_union([p for p in getattr(x,'geoms',[x]) if p.geom_type=='Polygon' and p.area>1]))
            if m:out[f'{i},{j}']=m
    return out
td={'T':T,'theater':tiles(th),'blue':tiles(blue),'red':tiles(red)}
print({k:len(v) for k,v in td.items() if k!='T'},'pieces',len(getattr(red,'geoms',[red])),len(getattr(blue,'geoms',[blue])),'bytes',len(json.dumps(td,separators=(',',':'))))
json.dump(td,open('terr.json','w'),separators=(',',':'))
import pickle;pickle.dump((th,blue,red),open('terr.pkl','wb'))
