import json,re,sys
from collections import Counter
o=lambda n:f"{n}{'th' if n%100 in(11,12,13) else {1:'st',2:'nd',3:'rd'}.get(n%10,'th')}"
# type: kind, brigades, name, short
TY={'i':('inf','iii','Infantry Division','Inf'),'p':('arm','amm','Panzer Division','Pz'),'m':('mech','mm','Motorized Division','Mot'),'s':('inf','ii','Security Division','Sec'),
 'c':('inf','iii','Cavalry Division','Cav'),'l':('inf','ii','Light Division','Lt'),'g':('inf','ii','Mountain Division','Mtn'),'b':('inf','i*X','Mountain Brigade','Mtn'),'k':('inf','i*X','Cavalry Brigade','Cav'),
 'ri':('inf','iii','Infantry Division','Inf'),'r':('inf','iii','Rifle Division','Rif'),'q':('inf','iii','Mountain Rifle Division','Mtn Rif'),'t':('arm','aam','Tank Division','Tank'),'o':('mech','mma','Motorized Division','Mot'),
 'y':('inf','ii','Cavalry Division','Cav'),'v':('inf','i*X','Airborne Brigade','Abn')}
# strength at the start: men, supply, organisation (% of a full brigade), by nation and kind of unit
ST={'G':(100,100,100),'R':(90,75,75),'K':(85,75,75),'S':(65,65,70),'T':(60,50,55)}
OV={'s':(65,60,70),'t':(65,45,55),'o':(65,45,55),'v':(75,60,80)}
C=[];cur=None
for ln in open('oob.txt'):
    ln=ln.strip()
    if not ln or ln[0]=='#':continue
    if ln[0]=='@':
        side,nat,grp=ln[1:].split(' ',2);continue
    head,rest=re.split(r'\s*:\s*',ln,maxsplit=1);us=[]
    for t in rest.split(';'):
        t=t.strip();F=t.endswith(' F');t=t[:-2].strip() if F else t
        t,ll=t.rsplit(' ',1);pos=[float(x) for x in ll.split(',')];n=nat
        if '|' in t:nm,sh,k,num,b=t.split('|');num=int(num);ty=''
        else:
            num,ty=t.split();num=int(num);k,b,nm,sh=TY[ty];ro=nat=='R' or ty=='ri'
            if ro:n='R'
            nm=f"{o(num)} {'Romanian ' if ro else ''}{nm}";sh=f"{num} {'Ro ' if ro else ''}{sh}"
        if 'Romanian' in nm:n='R'
        b,_,sz=b.partition('*');s=OV.get(ty,ST[n]);
        if '1st Hungarian Mot' in nm or '2nd Hungarian Mot' in nm:s=ST['K']
        us.append([nm,sh,k,sz or 'XX',num,b,*pos,*s,1 if F else 0])
    if head=='-':C.append([side,grp,None,us])
    else:
        nm,sh,k,num=head.split('|')
        la=sum(u[6] for u in us)/len(us);lo=sum(u[7] for u in us)/len(us)
        C.append([side,grp,[nm,sh,k,int(num),round(la,3),round(lo,3)],us])
import math,pickle
from shapely.geometry import Point
from shapely import prepare
R=6378137.0;merc=lambda la,lo:Point(R*math.radians(lo),R*math.log(math.tan(math.pi/4+math.radians(la)/2)))
th,b_,r_=pickle.load(open('terr.pkl','rb'));prepare(b_);prepare(r_)
km=lambda a,b:math.hypot((a[0]-b[0])*111.2,(a[1]-b[1])*111.2*math.cos(math.radians(a[0])))
# corps headquarters: behind their divisions, clear of every other unit
allp=[(u[6],u[7]) for c in C for u in c[3]]
for c in C:
    if not c[2]:continue
    sg=-1 if c[0]=='blue' else 1;best=None
    for back in (12,18,25,32,40,50):
        for off in (0,8,-8,16,-16,24,-24):
            la=c[2][4]+off/111.2;lo=c[2][5]+sg*back/(111.2*math.cos(math.radians(la)))
            d=min(km((la,lo),q) for q in allp)
            if d>9 and best is None and (b_ if c[0]=='blue' else r_).contains(merc(la,lo)):best=(la,lo)
    best=best or (c[2][4],c[2][5]);c[2][4],c[2][5]=round(best[0],3),round(best[1],3);allp.append(best)
json.dump(C,open('units.json','w'),separators=(',',':'),ensure_ascii=False)
for s in('blue','red'):
    us=[u for c in C if c[0]==s for u in c[3]];print(s,len(us),'units',sum(1 for c in C if c[0]==s and c[2]),'corps',Counter(u[1].split()[-1] for u in us).most_common(14),'front',sum(u[11] for u in us))
    d=[n for n,k in Counter(u[0] for u in us).items() if k>1];print(' duplicates',d)
b,r=b_,r_
for c in C:
    g=b if c[0]=='blue' else r
    for u in c[3]+([c[2][:2]+[0]*4+c[2][4:6]+[0]*4] if c[2] else []):
        d=g.distance(merc(u[6],u[7]))/1700
        if d>(12 if u[11] else 0):print('OFF own ground',c[0],u[0],u[6],u[7],round(d,1),'km')
