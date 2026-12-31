/* ---------- rivers: crossing one at least 50 m wide takes time ----------
   rivers/ holds the river and canal areas that wide (same tiles as water/, made by tools/water/river_tiles.py). They
   aren't closed ground. Where a unit's way leads over one there are three cases (kind):
   2 by a bridge, a major road over it within BRIDGE_M of the way: no stop, BAL.bridgeSpd % less speed;
   1 at least 100 m wide there: BAL.riverWait hours on the near bank, over at BAL.riverSpd % less speed, and as long again
     on the far bank; 0 narrower: the same with BAL.riverWait2.
   u.ford: the wait it is in or has just done, {far (which bank), t (clock when it's over), p (where)}. */
const BRIDGE_M=1000,BIG_M=46; // BIG_M: metres from the nearest bank at the deepest point that make it a 100 m river (less a little for rounding)
let ridx=null;const rvData=new Map(),rvWait=new Map();
const rvOn=()=>BAL.riverSpd<0||BAL.riverWait>0||BAL.riverWait2>0||BAL.bridgeSpd<0;
const rvWaitH=c=>[BAL.riverWait2,BAL.riverWait,0][c[2]],rvSlow=c=>Math.max(.02,1+(c[2]===2?BAL.bridgeSpd:BAL.riverSpd)/100);
const riverIndex=()=>ridx||(ridx=fetch('rivers/index.json?v='+BUILD).then(r=>{if(!r.ok)throw new Error('no river index');return r.json()}).catch(e=>{ridx=null;throw e}));
function riverTile(k){
  if(rvData.has(k))return null;let p=rvWait.get(k);if(p)return p;
  p=riverIndex().then(I=>I.tiles[k]?fetch(`rivers/t/${k}.bin.gz?v=${BUILD}`).then(r=>{if(!r.ok)throw new Error('river tile '+k);return gunzip(r)}).then(B=>readPolys(B,k)):[])
    .catch(()=>[]).then(P=>{rvData.set(k,P);rvWait.delete(k)}); // (can't be had: no rivers there)
  rvWait.set(k,p);return p;
}
// the tiles a line runs through; loads what's missing and returns a promise for it, or null if all is there
function riverLoad(pts){
  const K=new Set(),W=[];for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[i];
    for(let x=Math.floor(Math.min(a[1],b[1]));x<=Math.floor(Math.max(a[1],b[1]));x++)for(let y=Math.floor(Math.min(a[0],b[0]));y<=Math.floor(Math.max(a[0],b[0]));y++)K.add(x+'_'+y)}
  for(const k of K){const p=riverTile(k);if(p)W.push(p)}return W.length?Promise.all(W):null;
}
/* where a line crosses rivers: [[from,to,kind 0 or 1,[lat,lon] of the point furthest from a bank]], in metres from the
   line's END (which stays put as a unit walks), first one first. Only touching a bank is no crossing: never more than
   18 m in, or under 40 m in and out again on the same side. An island under 300 m across is part of the river. */
function riverCuts(pts){
  const n=pts.length,L_=[0];for(let i=1;i<n;i++)L_.push(L_[i-1]+map.distance(pts[i-1],pts[i]));const tot=L_[n-1];let I=[];
  for(let i=1;i<n;i++){const[ay,ax]=pts[i-1],[by,bx]=pts[i],dx=bx-ax,dy=by-ay,sg=L_[i]-L_[i-1];if(!sg)continue;
    const x0=Math.min(ax,bx),x1=Math.max(ax,bx),y0=Math.min(ay,by),y1=Math.max(ay,by),kx=MLAT*Math.cos(ay*D2M);
    for(let tx=Math.floor(x0);tx<=Math.floor(x1);tx++)for(let ty=Math.floor(y0);ty<=Math.floor(y1);ty++)for(const p of rvData.get(tx+'_'+ty)||[]){
      if(p.x1<x0||p.x0>x1||p.y1<y0||p.y0>y1)continue;const T=[];let odd=false;
      for(const R of p.rings)for(let k=0,j=R.length-2;k<R.length;j=k,k+=2){const cx=R[j],cy=R[j+1],ex=R[k]-cx,ey=R[k+1]-cy;
        if((cy>ay)!==(cy+ey>ay)&&ax<cx+ex*(ay-cy)/ey)odd=!odd; // starts inside?
        const q=dx*ey-dy*ex;if(!q)continue;const u=((cx-ax)*dy-(cy-ay)*dx)/q;if(u<0||u>=1)continue;const t=((cx-ax)*ey-(cy-ay)*ex)/q;if(t>=0&&t<=1)T.push({t,R,k})}
      T.sort((a,b)=>a.t-b.t);if(odd)T.unshift({t:0});if(T.length%2)T.push({t:1});
      for(let c=0;c<T.length;c+=2){const A=T[c],B=T[c+1],w=(B.t-A.t)*sg,m=Math.max(1,Math.min(41,2*Math.floor(w/30)+1));let deep=0,at=null;
        for(let s=0;s<m;s++){const t=A.t+(B.t-A.t)*(s+.5)/m,x=ax+dx*t,y=ay+dy*t;let d=1e9;
          for(const R of p.rings)for(let e=0,j=R.length-2;e<R.length;j=e,e+=2){
            if(R[j]===R[e]&&Number.isInteger(R[e])||R[j+1]===R[e+1]&&Number.isInteger(R[e+1]))continue; // a tile's edge, not a bank
            const ux=(R[j]-x)*kx,uy=(R[j+1]-y)*MLAT,vx=(R[e]-R[j])*kx,vy=(R[e+1]-R[j+1])*MLAT,l=vx*vx+vy*vy,h=l?Math.max(0,Math.min(1,-(ux*vx+uy*vy)/l)):0;
            d=Math.min(d,Math.hypot(ux+vx*h,uy+vy*h))}
          if(d>deep||!at){deep=d;at=[y,x]}}
        if(deep<40&&A.R&&A.R===B.R){ // out again on the bank it came from? Then the way between along the bank is short
          const R=A.R,f=Math.min(A.k,B.k),g=Math.max(A.k,B.k);let one=0,all=0;
          for(let k=0,j=R.length-2;k<R.length;j=k,k+=2){const l=Math.hypot((R[k]-R[j])*kx,(R[k+1]-R[j+1])*MLAT);all+=l;if(k>=f&&k<g)one+=l}
          if(Math.min(one,all-one)<3*w)continue}
        I.push([L_[i-1]+A.t*sg,L_[i-1]+B.t*sg,deep,at])}}}
  I.sort((a,b)=>a[0]-b[0]);
  const join=(l,c)=>{l[1]=Math.max(l[1],c[1]);if(c[2]>l[2]){l[2]=c[2];l[3]=c[3]}},J=[],O=[];
  for(const c of I){const l=J[J.length-1];if(l&&c[0]-l[1]<5)join(l,c);else J.push(c)} // over a bend in the line or a tile's edge
  for(const c of J){if(c[2]<18)continue;const l=O[O.length-1];if(l&&c[0]-l[1]<300)join(l,c);else O.push(c)}
  return O.map(c=>[tot-c[0],tot-c[1],c[2]>=BIG_M?1:0,c[3]]);
}
// is there a bridge at a crossing: a major road within BRIDGE_M that goes over the same river (15 m or more from its banks, not along them)?
function bridgeAt(q){
  const[la,lo]=q,kx=MLAT*Math.cos(la*D2M),dy=(BRIDGE_M+30)/MLAT,E=[]; // the river's banks level with here, in metres from here
  for(const p of rvData.get(Math.floor(lo)+'_'+Math.floor(la))||[]){if(lo<p.x0||lo>p.x1||la<p.y0||la>p.y1)continue;const e=[];let odd=false;
    for(const R of p.rings)for(let i=0,j=R.length-2;i<R.length;j=i,i+=2){const y=R[i+1],z=R[j+1];
      if((y>la)!==(z>la)&&lo<(R[j]-R[i])*(la-y)/(z-y)+R[i])odd=!odd;
      if(Math.max(y,z)<la-dy||Math.min(y,z)>la+dy)continue;
      e.push([(R[j]-lo)*kx,(z-la)*MLAT,(R[i]-lo)*kx,(y-la)*MLAT,R[j]===R[i]&&Number.isInteger(R[i])||y===z&&Number.isInteger(y)])}
    if(odd)E.push(...e)}
  if(!E.length)return false;
  const over=(x,y)=>{let o=false;for(const[a,b,c,d,edge]of E){if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)o=!o;
    if(!edge){const vx=c-a,vy=d-b,l=vx*vx+vy*vy,h=l?Math.max(0,Math.min(1,((x-a)*vx+(y-b)*vy)/l)):0;if(Math.hypot(a+vx*h-x,b+vy*h-y)<15)return false}}return o};
  return nearRoads(lo,la,BRIDGE_M,30).some(r=>{const e=RG.E[r.e],g=subRoad(e,Math.max(0,r.s-BRIDGE_M),Math.min(e.len,r.s+BRIDGE_M));
    for(let i=2;i<g.length;i+=2){const x0=(g[i-2]-lo)*kx,y0=(g[i-1]-la)*MLAT,x1=(g[i]-lo)*kx,y1=(g[i+1]-la)*MLAT,n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/15));
      for(let k=0;k<n;k++){const x=x0+(x1-x0)*(k+.5)/n,y=y0+(y1-y0)*(k+.5)/n;if(x*x+y*y<BRIDGE_M*BRIDGE_M&&over(x,y))return true}}
    return false});
}
// the roads round the crossings, for that; a promise while some are still to load, else null
const rvRoads=new Map();
function crossRoads(C){
  const W=[];for(const c of C){const[la,lo]=c[3];for(const x of new Set([Math.floor(lo-.017),Math.floor(lo+.017)]))for(const y of new Set([Math.floor(la-.01),Math.floor(la+.01)])){
    const k=x+'_'+y,s=rvRoads.get(k);if(s===true)continue;
    if(!s)rvRoads.set(k,roadIndex().then(()=>loadTile('d',k)).catch(()=>0).then(()=>{rvRoads.set(k,true)}));W.push(rvRoads.get(k))}}
  return W.length?Promise.all(W):null;
}
// the rivers still ahead on a unit's order; null while their tiles, or the roads there, load. Worked out once an order
const rvSeen=new WeakMap();
function rvAhead(u){
  if(!u.order||!rvOn())return[];
  const s=rvSeen.get(u);if(s&&s.o===u.order)return s.c;
  const P=[u.pos,...u.order.slice(1)];if(riverLoad(P))return null;
  const d=s&&s.o0===u.order?s.d:riverCuts(P);if(crossRoads(d)){rvSeen.set(u,{o0:u.order,d});return null}
  const c=d.map(x=>bridgeAt(x[3])?[x[0],x[1],2,x[3]]:x);rvSeen.set(u,{o:u.order,c});return c;
}
const fording=u=>u.ford&&u.ford.t>clockH&&map.distance(u.ford.p,u.pos)<150; // waiting on a bank
function inRiver(u){const c=rvAhead(u);if(!c||!c.length)return null;const l=kmLeft(u)*1000;return l<c[0][0]-1&&l>c[0][1]+1?c[0]:null}
const rvF=u=>{const c=inRiver(u);return c?rvSlow(c):1}; // its speed factor for the river it's crossing, if any
/* move a unit for dh hours at v km/h, rivers included: {km, arrived} */
function march(u,dh,v){
  const C=rvAhead(u);if(!C)return{km:0,arrived:false};
  if(!C.length&&!u.ford)return{km:v*dh,arrived:advance(u,v*dh*1000)};
  let now=clockH-dh,km=0,left=kmLeft(u)*1000;
  if(u.ford&&map.distance(u.ford.p,u.pos)>150)delete u.ford; // put somewhere else
  const wait=(far,w)=>{u.ford={far,t:now+w,p:u.pos.slice()}};
  const go=(m,s)=>{const d=Math.min(m,s*1000*(clockH-now)),was=u.order;now+=d/s/1000;km+=d/1000;left-=d;const a=advance(u,d+(left<.5?1:0));if(u.order&&u.order!==was)rvSeen.set(u,{o:u.order,c:C});return a};
  for(let i=0;i<60&&now<clockH-1e-9;i++){
    const c=C[0],w=c?rvWaitH(c):0,near=c&&left>c[0]-1&&left-c[0]<150; // at the bank of the next one
    if(u.ford&&!u.ford.far&&!near&&!(c&&left<=c[0]))delete u.ford; // sent another way
    if(u.ford&&u.ford.t>now){now=Math.min(clockH,u.ford.t);continue}
    if(u.ford&&u.ford.far)delete u.ford;
    if(!c){if(go(left,v))return{km,arrived:true};continue}
    if(left>c[0]+1){if(go(left-c[0],v))return{km,arrived:true};continue}
    if(left>c[0]-1&&w>0&&!u.ford){wait(false,w);continue}
    if(left>c[1]+1){if(go(left-c[1],v*rvSlow(c)))return{km,arrived:true};continue}
    C.shift();delete u.ford;if(left>1&&w>0)wait(true,w); // over
  }
  return{km,arrived:false};
}
// hours the rivers ahead add to a march at v km/h
function riverH(u,v){
  const C=rvAhead(u)||[],l=kmLeft(u)*1000;let h=0;
  C.forEach((c,i)=>{const w=rvWaitH(c),a=Math.min(l,c[0]);if(a>c[1])h+=(a-c[1])/1000/v*(1/rvSlow(c)-1);if(l>c[0]-1&&!(i===0&&u.ford&&!u.ford.far&&l-c[0]<150))h+=w;if(c[1]>1)h+=w});
  return h+(fording(u)?u.ford.t-clockH:0);
}
const rvTxt=C=>{const n=C.length,b=C.filter(c=>c[2]===2).length;return`crosses ${n>1?n+' rivers':'a river'}${b?n===1?' by a bridge':b===n?', all by bridges':`, ${b} of them by a bridge`:''}`};
// after a new order: say how many big rivers it crosses, once that's known
function riverNote(u,msg){
  if(!rvOn()||!u.order)return;const o=u.order,go=()=>{if(u.order!==o)return;const c=rvAhead(u);if(!c||!c.length)return;
    flash((msg?msg+' ':'')+`${msg?'It':'Order'} ${rvTxt(c)}: ${(h=>h<1?Math.max(1,Math.round(h*60))+' min':h.toFixed(1)+' h')(riverH(u,speedNow(u)))} more.`);if(selId===u.id)panel()};
  const P=[u.pos.slice(),...o.slice(1)];Promise.resolve(riverLoad(P)).then(()=>crossRoads(riverCuts(P))).then(go);
}
// on the terrain overlay
function paintRivers(el,c){
  const n=2**c.z,g=el.getContext('2d'),lo=x=>x/n*360-180,la=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))/D2M,X0=lo(c.x),X1=lo(c.x+1),Y0=la(c.y+1),Y1=la(c.y);
  g.beginPath();
  for(let a=Math.floor(X0);a<=Math.floor(X1);a++)for(let b=Math.floor(Y0);b<=Math.floor(Y1);b++)for(const p of rvData.get(a+'_'+b)||[]){
    if(p.x1<X0||p.x0>X1||p.y1<Y0||p.y0>Y1)continue;
    for(const R of p.rings)for(let i=0;i<R.length;i+=2){const x=((R[i]+180)/360*n-c.x)*256,r=R[i+1]*D2M,y=((1-Math.asinh(Math.tan(r))/Math.PI)/2*n-c.y)*256;i?g.lineTo(x,y):(g.closePath(),g.moveTo(x,y))}}
  g.closePath();g.fillStyle=g.strokeStyle=RV_COL;g.lineWidth=c.z<9?1:.8;g.fill('evenodd');g.stroke();
}
