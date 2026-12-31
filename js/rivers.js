/* ---------- rivers: crossing one at least 100 m wide takes time ----------
   rivers/ holds the river and canal areas that wide (same tiles as water/, made by tools/water/river_tiles.py). They
   aren't closed ground: a unit whose way leads over one, bridge or not, waits BAL.riverWait hours on the near bank, goes
   over at BAL.riverSpd % less speed, and waits as long again on the far bank before it moves on.
   u.ford: the wait it is in or has just done, {far (which bank), t (clock when it's over), p (where)}. */
let ridx=null;const rvData=new Map(),rvWait=new Map();
const rvOn=()=>BAL.riverSpd<0||BAL.riverWait>0,rvSlow=()=>Math.max(.02,1+BAL.riverSpd/100);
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
/* where a line crosses rivers: [[from,to] in metres from its END (which stays put as a unit walks), first one first].
   Only touching a bank (never more than 40 m in) is no crossing; an island under 300 m across is part of one. */
function riverCuts(pts){
  const n=pts.length,L_=[0];for(let i=1;i<n;i++)L_.push(L_[i-1]+map.distance(pts[i-1],pts[i]));const tot=L_[n-1];let I=[];
  for(let i=1;i<n;i++){const[ay,ax]=pts[i-1],[by,bx]=pts[i],dx=bx-ax,dy=by-ay,sg=L_[i]-L_[i-1];if(!sg)continue;
    const x0=Math.min(ax,bx),x1=Math.max(ax,bx),y0=Math.min(ay,by),y1=Math.max(ay,by),kx=MLAT*Math.cos(ay*D2M);
    for(let tx=Math.floor(x0);tx<=Math.floor(x1);tx++)for(let ty=Math.floor(y0);ty<=Math.floor(y1);ty++)for(const p of rvData.get(tx+'_'+ty)||[]){
      if(p.x1<x0||p.x0>x1||p.y1<y0||p.y0>y1)continue;const T=[];let odd=false;
      for(const R of p.rings)for(let k=0,j=R.length-2;k<R.length;j=k,k+=2){const cx=R[j],cy=R[j+1],ex=R[k]-cx,ey=R[k+1]-cy;
        if((cy>ay)!==(cy+ey>ay)&&ax<cx+ex*(ay-cy)/ey)odd=!odd; // starts inside?
        const q=dx*ey-dy*ex;if(!q)continue;const u=((cx-ax)*dy-(cy-ay)*dx)/q;if(u<0||u>=1)continue;const t=((cx-ax)*ey-(cy-ay)*ex)/q;if(t>=0&&t<=1)T.push(t)}
      T.sort((a,b)=>a-b);if(odd)T.unshift(0);if(T.length%2)T.push(1);
      for(let k=0;k<T.length;k+=2){let deep=0;const m=Math.max(1,Math.min(20,Math.ceil((T[k+1]-T[k])*sg/60))); // how far from a bank it gets
        for(let s=0;s<m&&deep<40;s++){const t=T[k]+(T[k+1]-T[k])*(s+.5)/m,x=ax+dx*t,y=ay+dy*t;let d=1e9;
          for(const R of p.rings)for(let e=0,j=R.length-2;e<R.length;j=e,e+=2){const ux=(R[j]-x)*kx,uy=(R[j+1]-y)*MLAT,vx=(R[e]-R[j])*kx,vy=(R[e+1]-R[j+1])*MLAT,l=vx*vx+vy*vy,h=l?Math.max(0,Math.min(1,-(ux*vx+uy*vy)/l)):0;
            d=Math.min(d,Math.hypot(ux+vx*h,uy+vy*h))}
          deep=Math.max(deep,d)}
        I.push([L_[i-1]+T[k]*sg,L_[i-1]+T[k+1]*sg,deep])}}}
  I.sort((a,b)=>a[0]-b[0]);const J=[];
  for(const c of I){const l=J[J.length-1];if(l&&c[0]-l[1]<5){l[1]=Math.max(l[1],c[1]);l[2]=Math.max(l[2],c[2])}else J.push(c)} // over a bend in the line or a tile's edge
  const O=[];for(const c of J){if(c[2]<40)continue;const l=O[O.length-1];if(l&&c[0]-l[1]<300)l[1]=c[1];else O.push(c)}
  return O.map(c=>[tot-c[0],tot-c[1]]);
}
// the rivers still ahead on a unit's order; null while their tiles load. Worked out once an order
const rvSeen=new WeakMap();
function rvAhead(u){
  if(!u.order||!rvOn())return[];
  const s=rvSeen.get(u);if(s&&s.o===u.order)return s.c;
  const P=[u.pos,...u.order.slice(1)];if(riverLoad(P))return null;
  const c=riverCuts(P);rvSeen.set(u,{o:u.order,c});return c;
}
const fording=u=>u.ford&&u.ford.t>clockH&&map.distance(u.ford.p,u.pos)<150; // waiting on a bank
function inRiver(u){const c=rvAhead(u);if(!c||!c.length)return false;const l=kmLeft(u)*1000;return l<c[0][0]-1&&l>c[0][1]+1}
/* move a unit for dh hours at v km/h, rivers included: {km, arrived} */
function march(u,dh,v){
  const C=rvAhead(u);if(!C)return{km:0,arrived:false};
  if(!C.length&&!u.ford)return{km:v*dh,arrived:advance(u,v*dh*1000)};
  let now=clockH-dh,km=0,left=kmLeft(u)*1000;const w=BAL.riverWait;
  if(u.ford&&map.distance(u.ford.p,u.pos)>150)delete u.ford; // put somewhere else
  const wait=far=>{u.ford={far,t:now+w,p:u.pos.slice()}};
  const go=(m,s)=>{const d=Math.min(m,s*1000*(clockH-now)),was=u.order;now+=d/s/1000;km+=d/1000;left-=d;const a=advance(u,d+(left<.5?1:0));if(u.order&&u.order!==was)rvSeen.set(u,{o:u.order,c:C});return a};
  for(let i=0;i<60&&now<clockH-1e-9;i++){
    const c=C[0],near=c&&left>c[0]-1&&left-c[0]<150; // at the bank of the next one
    if(u.ford&&!u.ford.far&&!near&&!(c&&left<=c[0]))delete u.ford; // sent another way
    if(u.ford&&u.ford.t>now){now=Math.min(clockH,u.ford.t);continue}
    if(u.ford&&u.ford.far)delete u.ford;
    if(!c){if(go(left,v))return{km,arrived:true};continue}
    if(left>c[0]+1){if(go(left-c[0],v))return{km,arrived:true};continue}
    if(left>c[0]-1&&w>0&&!u.ford){wait(false);continue}
    if(left>c[1]+1){if(go(left-c[1],v*rvSlow()))return{km,arrived:true};continue}
    C.shift();delete u.ford;if(left>1&&w>0)wait(true); // over
  }
  return{km,arrived:false};
}
// hours the rivers ahead add to a march at v km/h
function riverH(u,v){
  const C=rvAhead(u)||[],w=BAL.riverWait,l=kmLeft(u)*1000;let h=0;
  C.forEach((c,i)=>{const a=Math.min(l,c[0]);if(a>c[1])h+=(a-c[1])/1000/v*(1/rvSlow()-1);if(l>c[0]-1&&!(i===0&&u.ford&&!u.ford.far&&l-c[0]<150))h+=w;if(c[1]>1)h+=w});
  return h+(fording(u)?u.ford.t-clockH:0);
}
const rvTxt=n=>n?`crosses ${n>1?n+' rivers':'a river'}`:'';
// after a new order: say how many big rivers it crosses, once that's known
function riverNote(u,msg){
  if(!rvOn()||!u.order)return;const o=u.order,go=()=>{if(u.order!==o)return;const c=rvAhead(u);if(!c||!c.length)return;
    flash((msg?msg+' ':'')+`${msg?'It':'Order'} ${rvTxt(c.length)}: ${riverH(u,speedNow(u)).toFixed(1)} h more.`);if(selId===u.id)panel()};
  const p=riverLoad([u.pos,...o.slice(1)]);p?p.then(go):go();
}
// on the terrain overlay
function paintRivers(el,c){
  const n=2**c.z,g=el.getContext('2d'),lo=x=>x/n*360-180,la=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))/D2M,X0=lo(c.x),X1=lo(c.x+1),Y0=la(c.y+1),Y1=la(c.y);
  g.beginPath();
  for(let a=Math.floor(X0);a<=Math.floor(X1);a++)for(let b=Math.floor(Y0);b<=Math.floor(Y1);b++)for(const p of rvData.get(a+'_'+b)||[]){
    if(p.x1<X0||p.x0>X1||p.y1<Y0||p.y0>Y1)continue;
    for(const R of p.rings)for(let i=0;i<R.length;i+=2){const x=((R[i]+180)/360*n-c.x)*256,r=R[i+1]*D2M,y=((1-Math.asinh(Math.tan(r))/Math.PI)/2*n-c.y)*256;i?g.lineTo(x,y):(g.closePath(),g.moveTo(x,y))}}
  g.closePath();g.fillStyle=g.strokeStyle=RV_COL;g.lineWidth=c.z<10?1.5:.8;g.fill('evenodd');g.stroke();
}
