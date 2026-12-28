/* ---------- the brigade template editor ----------
   Opened from the Unit tool it shows the templates of the side being drawn; opened from a unit's panel it shows that
   unit's side, with which template each of its brigades uses. Editing a template changes every brigade that uses it. */
let brigEd=null,beT=null; // null: closed, 'new' or 'unit'; the id of the template shown
function openBrigEd(mode){brigEd=mode;beT=null;$('brigEd').dataset.k='';brigEdUi()}
// the numbers of one battalion, in words
function battHint(k){const B=BATT[k],o=[];
  if(B.atk)o.push(`+${B.atk} attack`);if(B.def)o.push(`+${B.def} defense${B.front?` (+${B.def+B.front} holding a front)`:''}`);if(B.brk)o.push(`+${B.brk} breakthrough`);
  if(B.rec)o.push(`+${B.rec} supply an hour out of battle, +${BAL.supRec} in battle`);if(B.box)o.push(`contact box reaches ${Math.round(B.box*100)}% further forward (once per unit)`);
  o.push(`+${num(B.mp)} men`,`+${B.use} supply use`);return o.join(' · ')}
const tplOpts=(side,kind,id)=>templates.filter(t=>t.side===side&&t.kind===kind).map(t=>`<option value="${esc(t.id)}"${t.id===id?' selected':''}>${esc(t.name)}${t.bn?' ('+battTxt(t.bn)+')':''}</option>`).join('');
const beUnit=()=>{const u=brigEd==='unit'?getSel():null;return u&&!u.type&&(u.brigs||[]).length?u:null};
const beShown=u=>{const S=u?u.side:side,t=tplBy(beT);return t&&t.side===S?t:u?tplBy(u.brigs[0].tp):tplNow(S,kind)};
function brigEdUi(){
  const o=tplOpts(side,kind,tplNow(side,kind).id),pk=$('tplPick');if(pk._h!==o){pk._h=o;pk.innerHTML=o}
  const p=$('brigEd'),u=beUnit();if(brigEd==='unit'&&!u)brigEd=null;
  p.classList.toggle('show',!!brigEd);if(!brigEd)return;
  const T=beShown(u),S=T.side,used=new Map();for(const x of units)for(const b of x.brigs||[])used.set(b.tp,(used.get(b.tp)||0)+1);
  const L=Object.keys(BRIG).flatMap(k=>templates.filter(t=>t.side===S&&t.kind===k));
  const key=JSON.stringify([brigEd,T.id,L.map(t=>[t,used.get(t.id)]),u&&[uName(u),u.brigs.map(b=>[b.id,b.tp])],BAL.supRec]);if(p.dataset.k===key)return;p.dataset.k=key; // unchanged: leave the controls alone
  $('beTitle').innerHTML=`Brigade templates · <span style="color:${COL[S]}">${sideName(S)}</span>`;
  $('beNote').textContent='Editing a template changes every brigade that uses it, in the field too.';
  const st=(l,v,b)=>`<span>${l} <b>${num(v)}</b>${v!==b?`<i>+${num(v-b)}</i>`:''}</span>`,t=bT(T),B=BRIG[T.kind],n=battN(T.bn),c=used.get(T.id)||0,same=u?u.brigs.filter(b=>b.kind===T.kind):[];
  $('beBody').innerHTML=(u?`<section class="be"><div class="beh"><b>${esc(uName(u))}</b></div>`+u.brigs.map(b=>`<label class="beu"><span>${esc(brigName(u,b))}</span><select data-btp="${esc(b.id)}">${tplOpts(S,b.kind,b.tp)}</select></label>`).join('')+'</section>':'')+
    '<section class="be bel">'+L.map(x=>`<button data-tpl="${esc(x.id)}"${x===T?' class="on" aria-pressed="true"':''}><b>${esc(x.name)}</b><small>${KIND_NAME[x.kind]}${x.bn?' · '+battTxt(x.bn):''}</small><em>${used.get(x.id)||0} in the field</em></button>`).join('')+'</section>'+
    `<section class="be"><div class="beh"><input id="beName" maxlength="40" aria-label="Template name" value="${esc(T.name)}"><button data-act="copy" title="Make a new template starting from this one">New from this</button>`+
      (same.some(b=>b.tp!==T.id)?`<button data-act="use">Use for ${same.length>1?'all '+same.length+' brigades':'this brigade'}</button>`:'')+(isStd(T)?'':'<button data-act="del">Delete</button>')+'</div>'+
      `<p class="note">${KIND_NAME[T.kind]} brigade · ${n} of ${MAX_BATT} battalions attached · used by ${c} brigade${c===1?'':'s'} in the field</p>`+
      `<div class="bes">${st('Attack',t.atk,B.atk)}${st('Defense',t.def,B.def)}${t.front?`<span>on a front <b>${t.def+t.front}</b></span>`:''}${st('Breakthrough',t.brk,B.brk)}${st('Men',t.mp,B.mp)}${st('Supply use',t.use,B.use)}</div>`+
      Object.keys(BATT).filter(k=>!BATT[k].only||BATT[k].only.includes(T.kind)).map(k=>{const c=T.bn&&T.bn[k]||0,nm=BATT[k].n.toLowerCase();
        return`<div class="ber${c?' on':''}"><span><b>${BATT[k].n}</b><small>${battHint(k)}</small></span><button data-bn="${k}" data-by="-1" aria-label="Remove a battalion: ${nm}"${c?'':' disabled'}>−</button><em>${c}</em><button data-bn="${k}" data-by="1" aria-label="Add a battalion: ${nm}"${n<MAX_BATT?'':' disabled'}>+</button></div>`}).join('')+'</section>';
}
const beDone=()=>{renderAll();battlesUi();save()};
$('tplPick').onchange=e=>{const t=tplBy(e.target.value);if(!t)return;tplSel[t.side][t.kind]=t.id;beT=null;brigEdUi();save()};
$('brigEdBtn').onclick=()=>openBrigEd(brigEd==='new'?null:'new');
$('beClose').onclick=()=>openBrigEd(null);
$('unitPanel').addEventListener('click',e=>{if(e.target.closest('[data-brigedit]'))openBrigEd(brigEd==='unit'?null:'unit')});
$('beBody').addEventListener('change',e=>{
  const u=beUnit(),T=beShown(u),v=e.target.value;
  if(e.target.id==='beName'){const n=v.trim();if(!n||n===T.name){e.target.value=T.name;return}commit();T.name=n;beT=T.id;beDone()}
  else if(e.target.dataset.btp&&u){const b=u.brigs.find(x=>x.id===e.target.dataset.btp),t=tplBy(v);if(!b||!t)return;commit();setTpl(b,t);beT=t.id;beDone()}
});
$('beBody').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const u=beUnit(),T=beShown(u),k=b.dataset.bn,inField=(f)=>{for(const x of units)for(const y of x.brigs||[])if(y.tp===T.id)f(y)};
  if(b.dataset.tpl){beT=b.dataset.tpl;brigEdUi();return}
  if(k){commit();T.bn=battOk({...T.bn,[k]:((T.bn&&T.bn[k])||0)+ +b.dataset.by},T.kind);inField(y=>setBatt(y,T.bn));beT=T.id;
    panel();supplyTick();drawBoxes();brigEdUi();battlesUi();save();return} // (no symbol on the map changes, so they aren't redrawn)
  const act=b.dataset.act;if(!act)return;
  if(act==='copy'){commit();const base=T.name.replace(/ \d+$/,'').slice(0,36);let i=2;while(templates.some(t=>t.side===T.side&&t.name===`${base} ${i}`))i++;
    const n={...T,id:newId(),name:`${base} ${i}`,bn:T.bn?{...T.bn}:null};templates.push(n);beT=n.id;
    if(brigEd==='new'&&T.side===side&&T.kind===kind)tplSel[side][kind]=n.id; // the next ones placed use it
    beDone();$('beName').select()}
  else if(act==='use'&&u){commit();for(const y of u.brigs)if(y.kind===T.kind)setTpl(y,T);beT=T.id;beDone()}
  else if(act==='del'&&!isStd(T)){const d=tplBy(T.side+'-'+T.kind),c=units.reduce((n,x)=>n+(x.brigs||[]).filter(y=>y.tp===T.id).length,0);
    commit();inField(y=>setTpl(y,d));templates=templates.filter(t=>t!==T);beT=d.id;beDone();flash(`\u201c${T.name}\u201d deleted.${c?` ${c} brigade${c===1?'':'s'} went back to \u201c${d.name}\u201d.`:''} Ctrl+Z to undo.`)}
});
