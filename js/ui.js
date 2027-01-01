/* ---------- UI ---------- */
$('toolBtns').innerHTML=TOOLS.map(t=>`<button data-tool="${t.id}" title="${t.name} (${t.key})">${ico(t.icon)}${t.name}<kbd>${t.key}</kbd></button>`).join('');
$('baseBtns').innerHTML=Object.entries(BASES).map(([k,[n]])=>`<button data-base="${k}" style="justify-content:center;padding:6px 4px">${n}</button>`).join('');
$('jump').innerHTML='<option value="">Choose a place…</option>'+PLACES.map((p,i)=>`<option value="${i}">${p[0]}</option>`).join('');
$('kindBtns').innerHTML=Object.entries(KINDS).map(([k,n])=>`<button data-kind="${k}">${n}</button>`).join('');
$('sizeBtns').innerHTML=Object.entries(SIZES).map(([k,n])=>`<button data-size="${k}" title="${n}">${k}</button>`).join('');

function setTool(t){
  tool=t;if(t!=='order'&&activeOg){activeOg=null;ordersPanel()}
  document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===t));
  const drawing=['front','arrow','order'].includes(t);
  drawing?map.dragging.disable():map.dragging.enable();
  el.classList.toggle('draw',drawing||t==='unit');el.classList.toggle('unitmode',t==='unit');el.classList.remove('bend');el.classList.toggle('erase',t==='erase');
  $('unitOpts').classList.toggle('show',t==='unit');
  el.classList.toggle('measure',t==='measure'||t==='height');if(t!=='height')clearHeights();
  t==='height'?map.attributionControl.addAttribution(ELEV_ATTR):map.attributionControl.removeAttribution(ELEV_ATTR);t==='measure'?map.doubleClickZoom.disable():map.doubleClickZoom.enable();
  if(t!=='measure')clearMeasure();
  $('hint').textContent=toolHint();
  $('omodes').hidden=t!=='order';$('mmodes').hidden=t!=='pan';$('fmodes').hidden=t!=='front';if(t==='front'&&fmode==='trace'){map.dragging.enable();el.classList.remove('draw')}roadUnit=null;if(t==='order'&&omode==='roads'){map.dragging.enable();el.classList.remove('draw')}
  const un=t!=='pan'&&t!=='order'&&unpick();
  if(un||t!=='pan'&&selId){selId=null;renderAll()}
}
function setSide(s){const was=side;side=s;if(was!==s){if(unpick())renderAll();battleMarks()}document.querySelectorAll('[data-side]').forEach(b=>b.classList.toggle('on',b.dataset.side===s));brigEdUi();save()}
function setBase(b){
  for(const[k,[,layer]]of Object.entries(BASES))k===b?layer.addTo(map):layer.remove();
  base=b;document.querySelectorAll('[data-base]').forEach(x=>x.classList.toggle('on',x.dataset.base===b));
  document.body.classList.toggle('sat',b==='sat');document.body.classList.toggle('topo',b==='topo');save();
}
function setDark(on){const was=dark;dark=on;if(was!==on)terrDark();document.body.classList.toggle('dark',on);$('darkTog').textContent='Dark map: '+(on?'on':'off');$('darkTog').setAttribute('aria-pressed',on);$('darkTog').classList.toggle('on',on);save();renderAll()}
$('darkTog').onclick=()=>setDark(!dark);
$('optJoin').onchange=e=>{optJoin=e.target.checked;save()};
$('optJump').onchange=e=>{optJump=e.target.checked;save()};
$('optBoxes').onchange=e=>{optBoxes=e.target.checked;drawBoxes();save()};
$('optSupHov').onchange=e=>{optSupHov=e.target.checked;supHover(null);save()};
$('optSupBr').onchange=e=>{optSupBr=e.target.checked;supHover(null);supLegend();if(selId)panel();save()};
function setKind(k){kind=k;document.querySelectorAll('[data-kind]').forEach(b=>b.classList.toggle('on',b.dataset.kind===k));beT=null;brigEdUi();save()}
function setSize(z){size=z;document.querySelectorAll('[data-size]').forEach(b=>b.classList.toggle('on',b.dataset.size===z));$('sizeLbl').textContent='Size: '+SIZES[z];save()}
const edit=fn=>{const o=getSel();if(!o)return;commit();fn(o);renderAll();save()};

document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.tool)setTool(b.dataset.tool);
  if(b.dataset.side)setSide(b.dataset.side);
  if(b.dataset.base)setBase(b.dataset.base);
  if(b.dataset.kind)setKind(b.dataset.kind);
  if(b.dataset.size)setSize(b.dataset.size);
});
$('rlist').addEventListener('click',e=>{
  const gr=e.target.closest('[data-rgrp]');if(gr){const k=gr.dataset.rgrp;if(!rOpen.delete(k))rOpen.add(k);roster();return}
  const r=e.target.closest('[data-unit]');if(!r)return;
  const u=units.find(x=>x.id===r.dataset.unit);if(!u)return;
  selId=u.id;renderAll();map.panInside(u.pos,{paddingTopLeft:[290,60],paddingBottomRight:[300,60]});
});
$('rosterTog').onclick=()=>{const c=$('roster').classList.toggle('closed');$('rosterTog').textContent=c?'Show':'Hide';$('rosterTog').setAttribute('aria-expanded',!c)};
$('undo').onclick=()=>{if(past.length){future.push(snap());restore(past.pop())}};
$('redo').onclick=()=>{if(future.length){past.push(snap());restore(future.pop())}};
$('clear').onclick=()=>loadScenario(SCENARIOS.find(x=>x.data===DEFAULT_SCEN)||SCENARIOS[0]); // Clear starts over from the default scenario
$('flip').onclick=()=>edit(f=>f.flip=!f.flip);
const swapSel=()=>getSel()?.type==='front'||getSel()?.kind?null:edit(o=>{o.side=o.side==='blue'?'red':'blue';
  if(!o.type){o.parent=null;for(const c of units)if(c.parent===o.id)c.parent=null;
    o.num=units.filter(x=>x!==o&&x.side===o.side&&x.kind===o.kind&&x.size===o.size).reduce((m,x)=>Math.max(m,x.num),0)+1}});
const delSel=()=>{if(!selId||getSel()?.type==='front')return;commit();feats=feats.filter(f=>f.id!==selId);removeUnit(selId);selId=null;renderAll();save()};
$('swap').onclick=swapSel;
$('del').onclick=delSel;$('upDel').onclick=delSel;
$('upOrder').onclick=()=>edit(u=>{u.order=null;u.exec=false});
$('upClose').onclick=()=>{selId=null;renderAll()};
const secClick=e=>{
  const r=e.target.closest('[data-unsector]'),gf=e.target.closest('[data-gofront]'),gu=e.target.closest('[data-goto]');
  if(r){const u=byId(r.dataset.unsector);if(u){commit();u.sector=null;renderAll();save()}return true}
  if(gf){selId=gf.dataset.gofront;renderAll();return true}
  if(gu&&e.currentTarget.id==='sel'){const u=byId(gu.dataset.goto);if(u){selId=u.id;renderAll();map.panInside(u.pos,{paddingTopLeft:[290,60],paddingBottomRight:[300,60]})}return true}
};
$('sel').addEventListener('click',secClick);
$('fname').onfocus=()=>commit();
$('fname').oninput=e=>{const f=getSel();if(f&&f.type==='front'){const t=marks.tags.find(t=>t.id===f.id);f.name=e.target.value.slice(0,40)||f.name;if(t)t.name=f.name;save()}};
$('fname').onchange=()=>renderAll();
$('fname').onkeydown=e=>{if(e.key==='Enter'||e.key==='Escape')e.target.blur()};
$('unitPanel').addEventListener('click',e=>{if(secClick(e))return;
  const g=e.target.closest('[data-goto]'),d=e.target.closest('[data-detach]');
  if(g){const u=byId(g.dataset.goto);if(u){selId=u.id;renderAll();map.panInside(u.pos,{paddingTopLeft:[290,60],paddingBottomRight:[300,60]})}}
  if(d){const c=byId(d.dataset.detach);if(c){commit();c.parent=null;renderAll();save()}}
  const db=e.target.closest('[data-detbrig]');if(db){const d=getSel();if(d)detachBrig(d,db.dataset.detbrig);return}
  if(e.target.id==='upAttach'){const c=byId($('upPick').value),to=getSel();if(c&&to?.size==='XXX'&&c.size==='XX'&&corpsDivs(to).length>=CORPS_MAX){flash(`${uName(to)} is full: ${CORPS_MAX} divisions at most.`);return}if(c){commit();c.parent=selId;renderAll();save()}}
});
/* scenarios: the starting ones built in, and your own. Your own is a snapshot of a whole game (units with their brigades,
   positions, sectors and orders; fronts, ground, depots, battles, the clock), kept in this browser. Loading one puts it
   in place of the current game and reloads the page (the view settings you have now are kept). */
const SC_KEY=KEY+'.custom';
const customScens=()=>{try{const a=JSON.parse(localStorage.getItem(SC_KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.id&&x.s):[]}catch(e){return[]}};
const putCustom=a=>{try{localStorage.setItem(SC_KEY,JSON.stringify(a));return true}catch(e){flash('Could not keep that scenario: the browser\u2019s storage is full ('+e.name+'). Download some and delete them here.');return false}};
const theaterName=th=>(SCENARIOS.find(x=>x.data===th)||{}).name||th;
function scenarioMenu(){
  const C=customScens().sort((a,b)=>b.t-a.t);
  $('scenario').innerHTML='<option value="">Load a scenario…</option><optgroup label="Starting">'+SCENARIOS.map((sc,i)=>`<option value="${i}">${esc(sc.name)}</option>`).join('')+'</optgroup>'+
    (C.length?'<optgroup label="Yours">'+C.map(c=>`<option value="c:${esc(c.id)}">${esc(c.name)}</option>`).join('')+'</optgroup>':'');
}
// which of your scenarios the game came from (null: none), so it can be updated in one click
const SC_FROM=KEY+'.from';
const scFrom=()=>{let id=null;try{id=localStorage.getItem(SC_FROM)}catch(e){}return customScens().find(c=>c.id===id)||null};
function setFrom(id){try{id?localStorage.setItem(SC_FROM,id):localStorage.removeItem(SC_FROM)}catch(e){}scUpdUi()}
function scUpdUi(){const c=scFrom(),b=$('scUpd');b.hidden=!c;if(c){b.textContent=`Update \u201c${c.name}\u201d`;b.title=`Overwrite \u201c${c.name}\u201d with the game as it is now`}}
const scEntry=(id,name)=>({id,name,t:Date.now(),theater:theaterId,units:units.length,s:saveObj()});
function overwrite(id){
  const C=customScens(),c=C.find(x=>x.id===id);if(!c)return;
  if(!confirm(`Overwrite \u201c${c.name}\u201d with the game as it is now?`+(c.theater!==theaterId?` It is on a different map (${theaterName(c.theater).split(/[:,(]/)[0].trim()}).`:'')+' The old version can\u2019t be brought back.'))return;
  if(putCustom(C.map(x=>x===c?scEntry(c.id,c.name):x))){setFrom(c.id);scenarioMenu();flash(`Updated \u201c${c.name}\u201d.`)}
}
$('scUpd').onclick=()=>{const c=scFrom();if(c)overwrite(c.id)};
function loadCustom(id){
  const c=customScens().find(x=>x.id===id);if(!c)return;
  if(!confirm(`Load \u201c${c.name}\u201d? It replaces the game you have now, and Undo can\u2019t bring that back.`))return;
  const cur=saveObj(),keep=['dark','base','baseV','roadsOn','terrOn','terrTV','supplyOn','shadeOn','imperial','unitsV','optBoxes','optSupHov','optSupBr','optJump','rate','rateV','side','kind','size','sizeV','omode','mmode','fmode'];
  const s={...c.s};for(const k of keep)if(k in cur)s[k]=cur[k];
  holdSave=true;try{localStorage.setItem(KEY,JSON.stringify(s))}catch(e){holdSave=false;flash('Could not load it: the browser refused ('+e.name+').');return}
  setFrom(id);
  location.reload();
}
$('scenario').onchange=e=>{const v=e.target.value;e.target.value='';if(v.startsWith('c:'))loadCustom(v.slice(2));else{const sc=SCENARIOS[v];if(sc)loadScenario(sc)}};
$('scSave').onclick=()=>{
  const C=customScens(),def=`${(SCENARIOS.find(x=>x.data===theaterId)||{name:'Scenario'}).name.split(/[:,(]/)[0].trim()} · ${clockText(clockH+6)}`;
  const name=(prompt('Name for this scenario:',def)||'').trim().slice(0,80);if(!name)return;
  const old=C.find(x=>x.name===name);
  if(old&&!confirm(`You already have \u201c${name}\u201d. Replace it with the game as it is now?`))return;
  const entry=scEntry(old?old.id:newId(),name);
  if(putCustom(old?C.map(x=>x===old?entry:x):[...C,entry])){setFrom(entry.id);scenarioMenu();flash(`Saved \u201c${name}\u201d. Load it from the Scenario menu.`)}
};
function scenarioList(){
  const C=customScens().sort((a,b)=>b.t-a.t);
  $('scList').innerHTML=C.length?C.map(c=>`<div class="scrow"><div><b>${esc(c.name)}</b><small>${esc(theaterName(c.theater).split(/[:,(]/)[0].trim())} · ${c.units??(c.s.units||[]).length} units · saved ${new Date(c.t).toLocaleString()}</small></div>`+
    `<button data-scload="${esc(c.id)}">Load</button><button data-scover="${esc(c.id)}" title="Replace it with the game as it is now">Overwrite</button><button data-scdown="${esc(c.id)}">Download</button><button data-scdel="${esc(c.id)}">Delete</button></div>`).join('')
    :'<p class="note">None yet. Set up a game and press \u201cSave as scenario\u2026\u201d.</p>';
}
$('scManage').onclick=()=>{scenarioList();$('scDlg').showModal()};
$('scClose').onclick=()=>$('scDlg').close();
$('scList').addEventListener('click',e=>{
  const ld=e.target.closest('[data-scload]'),dn=e.target.closest('[data-scdown]'),dl=e.target.closest('[data-scdel]');
  const ov=e.target.closest('[data-scover]');if(ov){overwrite(ov.dataset.scover);scenarioList();return}
  if(ld){$('scDlg').close();loadCustom(ld.dataset.scload);return}
  if(dn){const c=customScens().find(x=>x.id===dn.dataset.scdown);if(!c)return;
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({frontlineScenario:1,...c})],{type:'application/json'}));
    a.download=c.name.replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-').slice(0,60)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return}
  if(dl){const C=customScens(),c=C.find(x=>x.id===dl.dataset.scdel);if(!c||!confirm(`Delete \u201c${c.name}\u201d?`))return;putCustom(C.filter(x=>x!==c));scenarioList();scenarioMenu();scUpdUi()}
});
$('scImport').onclick=()=>$('scFile').click();
$('scFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text());if(!d||d.frontlineScenario!==1||!d.s||d.s.ground!==2||!SCEN_FILES[d.s.theater])throw new Error('not a scenario');
    const C=customScens();let name=String(d.name||'Imported').slice(0,80);while(C.some(x=>x.name===name))name+=' (imported)';
    const entry={id:newId(),name,t:Date.now(),theater:d.s.theater,units:(d.s.units||[]).length,s:d.s};
    if(putCustom([...C,entry])){scenarioList();scenarioMenu();flash(`Imported \u201c${name}\u201d.`)}}
  catch(err){flash('That file isn\u2019t a Frontline sketch scenario.')}};
scenarioMenu();scUpdUi();
$('jump').onchange=e=>{const p=PLACES[e.target.value];if(p)map.flyTo([p[1],p[2]],p[3],{duration:1.2});e.target.value=''};
$('io').onclick=()=>{$('json').value=JSON.stringify({version:4,mpV:2,theater:theaterId,terr,marks,claims,ogroups,features:userFeats(),units,gains,clockH,depots,templates});$('dlg').showModal()};
$('close').onclick=()=>$('dlg').close();
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('json').value);$('copy').textContent='Copied'}catch(e){$('json').select();$('copy').textContent='Press Ctrl+C'}setTimeout(()=>$('copy').textContent='Copy',1500)};
const pair=p=>[+p[0],+p[1]];
$('load').onclick=()=>{
  try{const d=JSON.parse($('json').value);
    if(d&&SCEN_FILES[d.theater]&&!SCENARIO_DATA[d.theater]){ensureData(d.theater).then(()=>$('load').click(),()=>flash('Could not load that save\u2019s scenario.'));return}
    if(d.version!==4||!SCENARIO_DATA[d.theater]||!d.terr)throw new Error('needs a version 4 save');
    const fs=(d.features||[]).filter(f=>f&&f.type==='arrow'&&Array.isArray(f.pts));
    const us=(d.units||[]).filter(u=>u&&Array.isArray(u.pos));
    if(d.mpV!==2)oldMen(us);
    commit();setFrom(null);setTemplates(d.templates);
    feats=fs.map(f=>({id:String(f.id||newId()),type:f.type,side:f.side==='red'?'red':'blue',flip:!!f.flip,pts:f.pts.map(pair),...(typeof f.name==='string'?{name:f.name.slice(0,40)}:{})}));
    units=normalize(us.map(u=>({id:String(u.id||newId()),side:u.side==='red'?'red':'blue',kind:u.kind,size:u.size,num:u.num,parent:u.parent==null?null:String(u.parent),
      exec:!!u.exec,...(typeof u.pin==='string'?{pin:u.pin}:{}),pos:pair(u.pos),order:Array.isArray(u.order)&&u.order.length>1?u.order.map(pair):null,
      sector:u.sector&&Array.isArray(u.sector.a)&&Array.isArray(u.sector.b)?{front:String(u.sector.front),a:pair(u.sector.a),b:pair(u.sector.b)}:null,
      ...(Array.isArray(u.brigs)?{brigs:u.brigs}:{}),
      ...(typeof u.og==='string'?{og:u.og}:{}),...(u.join?{join:u.join}:{}),nm:u.nm,sh:u.sh,grp:u.grp,...(typeof u.mtn==='boolean'?{mtn:u.mtn}:{}),...(u.ford?{ford:u.ford}:{})})));
    ogroups=(Array.isArray(d.ogroups)?d.ogroups:[]).filter(g=>g&&typeof g.id==='string').map(g=>({id:g.id,name:String(g.name||'Group').slice(0,40)}));activeOg=null;
    gains=normGains(d.gains);useTheater(d.theater);BAL.fuelKm=scenFuel(d.theater);balShow();terr={blue:d.terr.blue||{},red:d.terr.red||{}};markAllMod(d.theater);marks=d.marks||{tags:[],splits:[]};claims=d.claims||{blue:[],red:[]};clockH=+d.clockH||0;
    if(Array.isArray(d.depots)){depots=d.depots.filter(x=>x&&Array.isArray(x.pos)).map(x=>({side:x.side==='red'?'red':'blue',name:String(x.name||'Supply').slice(0,40),pos:pair(x.pos)}));drawDepots()}
    selId=null;resetGround();renderAll();save();$('dlg').close();
    const all=[...feats.flatMap(f=>f.pts),...units.map(u=>u.pos)];
    if(all.length)map.fitBounds(L.latLngBounds(all),{padding:[60,60]});
  }catch(e){$('json').style.borderColor='var(--red)';flash(/version 4/.test(e.message)?'That save is from before territories. Older saves can\u2019t be loaded any more.':'Couldn\u2019t read that JSON.');setTimeout(()=>$('json').style.borderColor='',1200)}
};
document.addEventListener('keydown',e=>{
  if(e.target.matches('textarea,input,select')||$('dlg').open)return;
  const k=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).click();return}
  if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();$('redo').click();return}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(k==='escape'&&escDrag())return;
  const t=TOOLS.find(x=>x.key.toLowerCase()===k);if(t){setTool(t.id);return}
  if(tool==='height'&&hPins.length){
    if(k==='escape'){clearHeights();return}
    if(k==='backspace'||k==='delete'){e.preventDefault();hPins.pop();drawHeights();return}
  }
  if(tool==='measure'&&mPts.length){
    if(k==='enter'){finishMeasure();return}
    if(k==='escape'){clearMeasure();return}
    if(k==='backspace'||k==='delete'){e.preventDefault();mPts.pop();mDone=false;drawMeasure();return}
  }
  if(k==='d'){setDark(!dark);return}
  if(k==='p'){$('play').click();return}
  if(k==='enter'){$('exec').click();return}
  if(k==='x'){selId?swapSel():setSide(side==='blue'?'red':'blue')}
  if((k==='delete'||k==='backspace')&&selId)delSel();
  if(k==='escape'){selId=null;unpick();renderAll()}
});

