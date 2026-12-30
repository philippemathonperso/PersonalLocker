'use strict';
const KEY='coffre-v1', ITER=600000;
const FIELDS=[['banque','Banque'],['titulaire','Titulaire'],['intitule','Type de compte'],['numero','N° de compte'],['iban','IBAN'],['bic','BIC'],['adresse','Adresse de la banque'],['contact','Contact (nom, téléphone, e-mail)'],['note','Note libre'],['montant','Montant (€)'],['dispo','Disponibilité'],['deblocage','Date de déblocage (si bloqué)'],['versement','Versement mensuel prévu (€)'],['rendement','Rendement annuel estimé (%)']];
const RULE='20 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial.';
const strong=pw=>pw.length>=20&&[/\p{Ll}/u,/\p{Lu}/u,/\d/,/[^\p{L}\d]/u].every(r=>r.test(pw));
const TYPES=['Compte courant','Compte joint','Compte professionnel','Compte à l’étranger','Livret A','Livret Bleu','LDDS','LEP','Livret Jeune','Livret d’épargne','CEL','PEL','Compte à terme','Compte-titres','PEA','PEA-PME','Assurance-vie','Contrat de capitalisation','PER','PEE','PERCO','PERCOL','Compte crypto','Carte prépayée'];
const OTHER='Autre (saisir)…';
const isLoan=a=>/^(Crédit|Prêt)/.test(a.intitule||'');
// Liste connue + types ajoutés à la main, réutilisables d'une fiche à l'autre
function typeField(value){
  const all=[...new Set([...TYPES,...data.accounts.map(a=>a.intitule).filter(Boolean)])];
  const sel=el('select',{},...['',...all,OTHER].map(t=>el('option',{value:t,textContent:t||'Choisir…'})));
  const free=el('input',{placeholder:'Nouveau type de compte',autocomplete:'off',hidden:true});
  sel.value=value;sel.onchange=()=>{free.hidden=sel.value!==OTHER};
  return {nodes:[sel,free],get value(){return sel.value===OTHER?free.value:sel.value}};
}
const LOAN_FIELDS=[['intitule','Intitulé du crédit'],['banque','Banque ou organisme'],['titulaire','Emprunteur(s)'],['numero','N° de contrat'],['debut','Date de souscription'],['fin','Date de fin'],['taux','Taux (%)'],['assurance','Assurance emprunteur'],['contact','Contact (nom, téléphone, e-mail)'],['note','Note libre'],['montant','Montant emprunté (€)'],['mensualite','Mensualité (€)'],['restant','Capital restant dû (€)']];
const AMOUNTS=['montant','mensualite','restant','versement','rendement'], DATES=['debut','fin','deblocage'];
const num=v=>parseFloat(String(v||'').replace(/\s/g,'').replace(',','.'))||0;
const eur=n=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const today=()=>new Date().toLocaleDateString('sv-SE');
// Sans choix explicite, ces types sont considérés comme bloqués
const dispoOf=a=>a.dispo||(/^(PER|PEE|PERCO|PERCOL|Compte à terme)$/.test(a.intitule||'')?'Bloqué':'Disponible');
// Bloqué sans date de déblocage : reste bloqué
const freeAt=(a,date)=>dispoOf(a)!=='Bloqué'||(!!a.deblocage&&a.deblocage<=date);
// Valeur après n années : intérêts composés annuels + versements
function valueIn(a,n){
  const r=num(a.rendement)/100, v=12*num(a.versement), g=(1+r)**n;
  return num(a.montant)*g+(r?v*(g-1)/r:v*n);
}
function project(d,year){
  const now=+today().slice(0,4), date=year===now?today():year+'-12-31';
  const rows=d.accounts.filter(a=>!isLoan(a)).map(a=>({a,value:valueIn(a,year-now),free:freeAt(a,date)}));
  const sum=f=>rows.filter(r=>r.free===f).reduce((s,r)=>s+r.value,0);
  const loans=(d.loans||[]).filter(l=>!l.fin||l.fin.slice(0,4)>=String(year));
  return {rows,free:sum(true),blocked:sum(false),monthly:loans.reduce((s,l)=>s+num(l.mensualite),0)};
}
const KINDS={accounts:{fields:FIELDS,one:'compte',neu:'Nouveau compte'},loans:{fields:LOAN_FIELDS,one:'prêt',neu:'Nouveau prêt'}};
const strip=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!AMOUNTS.includes(k)));
const fmt=(k,v)=>DATES.includes(k)?v.split('-').reverse().join('/'):v;
const app=document.getElementById('app');
let data=null, pass=null, hiddenAt=0;

const b64=u=>{let s='';new Uint8Array(u).forEach(c=>s+=String.fromCharCode(c));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pw,salt){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITER,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(obj,pw){
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(pw,salt),new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({v:1,salt:b64(salt),iv:b64(iv),ct:b64(ct)});
}
async function open_(txt,pw){
  const e=JSON.parse(txt);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv)},await derive(pw,unb64(e.salt)),unb64(e.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
const save=async()=>localStorage.setItem(KEY,await seal(data,pass));

// Version enfant : les montants sont retirés des données, pas seulement masqués
function forChild(d){
  return {role:'enfant',deleted:d.deleted,accounts:d.accounts.map(strip),loans:(d.loans||[]).map(strip)};
}
// Fusion entre parents : la fiche modifiée en dernier l'emporte
function merge(mine,theirs){
  const deleted={...mine.deleted};
  for(const [id,t] of Object.entries(theirs.deleted||{})) deleted[id]=Math.max(t,deleted[id]||0);
  const out={role:mine.role,deleted};
  for(const kind of Object.keys(KINDS)){
    const by=new Map();
    for(const a of [...(mine[kind]||[]),...(theirs[kind]||[])]) if(!by.has(a.id)||a.maj>by.get(a.id).maj) by.set(a.id,a);
    out[kind]=[...by.values()].filter(a=>!(deleted[a.id]>=a.maj));
  }
  return out;
}

function el(tag,props={},...kids){const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n}
const btn=(t,fn,cls='')=>el('button',{type:'button',textContent:t,onclick:fn,className:cls});
const pwInput=ph=>el('input',{type:'password',placeholder:ph,autocomplete:'off'});
const show=(...n)=>{app.replaceChildren(...n);scrollTo(0,0)};

function pickFile(then){
  const i=el('input',{type:'file',onchange:async()=>then(await i.files[0].text())});
  show(el('h2',{textContent:'Choisir le fichier reçu'}),i,btn('Annuler',()=>data?list():lock(),'alt'));
}
function askImport(txt){
  const p=pwInput('Mot de passe du fichier'), err=el('p',{className:'err'});
  show(el('h2',{textContent:'Importer'}),p,err,btn('Importer',async()=>{
    let got;
    try{got=await open_(txt,p.value)}catch{err.textContent='Mot de passe ou fichier incorrect.';return}
    if(!data){data=got;pass=p.value}
    else if(data.role==='parent'){
      if(got.role!=='parent'){err.textContent='Un fichier enfant ne s’importe pas sur un téléphone parent.';return}
      data=merge(data,got);
    } else {
      if(got.role!=='enfant'){err.textContent='Ce fichier est réservé aux parents.';return}
      data=got;
    }
    await save();list();
  }),btn('Annuler',()=>data?list():lock(),'alt'));
}
function lock(){
  data=pass=null;
  const stored=localStorage.getItem(KEY), p=pwInput('Mot de passe'), err=el('p',{className:'err'});
  if(stored){
    show(el('h1',{textContent:'🔒 Coffre familial'}),p,err,btn('Déverrouiller',async()=>{
      try{data=await open_(stored,p.value);pass=p.value;list()}catch{err.textContent='Mot de passe incorrect.'}
    }));
  } else {
    const p2=pwInput('Confirmer le mot de passe');
    show(el('h1',{textContent:'Coffre familial'}),el('p',{textContent:'Premier parent : créez le coffre. Les autres : importez le fichier reçu.'}),p,p2,el('p',{textContent:RULE}),err,
      btn('Créer un coffre parent',async()=>{
        if(!strong(p.value)){err.textContent=RULE;return}
        if(p.value!==p2.value){err.textContent='Les deux saisies diffèrent.';return}
        pass=p.value;data={role:'parent',accounts:[],deleted:{}};await save();list();
      }),btn('Importer un fichier',()=>pickFile(askImport),'alt'));
  }
}
function list(){
  const parent=data.role==='parent';
  const now=parent?project(data,+today().slice(0,4)):null;
  show(el('h1',{textContent:parent?'Nos comptes':'Les comptes'}),
    ...(parent?[el('p',{textContent:'Disponible : '+eur(now.free)}),el('p',{textContent:'Bloqué : '+eur(now.blocked)}),el('p',{textContent:'Total hors crédits : '+eur(now.free+now.blocked)}),
      btn('Argent disponible / bloqué',availability),btn('Projection des liquidités',projection),btn('+ Ajouter un compte',()=>edit('accounts'))]:[]),
    ...data.accounts.map(a=>card('accounts',a,[a.banque,a.intitule,a.titulaire])),
    el('h2',{textContent:'Prêts en cours'}),
    ...(parent?[btn('+ Ajouter un prêt',()=>edit('loans'))]:[]),
    ...(data.loans||[]).map(a=>card('loans',a,[a.intitule,a.banque,a.fin&&'fin le '+fmt('fin',a.fin)])),
    el('h2',{textContent:'Partage'}),
    ...(parent?[btn('Exporter pour l’autre parent',()=>exportAs('parent'),'alt'),btn('Exporter pour les enfants',()=>exportAs('enfant'),'alt')]:[]),
    btn('Importer une mise à jour des données',()=>pickFile(askImport),'alt'),btn('Verrouiller',lock,'alt'));
}
function card(kind,a,parts){
  return btn(parts.filter(Boolean).join(' · ')||'Sans nom',()=>data.role==='parent'?edit(kind,a):view(kind,a),'card');
}
const lineOf=r=>card('accounts',r.a,[r.a.banque,r.a.intitule,eur(r.value),!r.free&&r.a.deblocage&&'libre le '+fmt('deblocage',r.a.deblocage)]);
function availability(){
  if(data.role!=='parent')return list();
  const p=project(data,+today().slice(0,4));
  show(el('h1',{textContent:'Disponible / bloqué'}),
    el('h2',{textContent:'Argent disponible : '+eur(p.free)}),...p.rows.filter(r=>r.free).map(lineOf),
    el('h2',{textContent:'Argent bloqué : '+eur(p.blocked)}),...p.rows.filter(r=>!r.free).map(lineOf),
    btn('Retour',list,'alt'));
}
function projection(){
  if(data.role!=='parent')return list();
  const now=+today().slice(0,4);
  const last=Math.max(now+40,...data.accounts.map(a=>+(a.deblocage||'').slice(0,4)));
  const out=el('div'), title=el('h2');
  const slider=el('input',{type:'range',min:now,max:last,step:1,value:now});
  const draw=()=>{
    const year=+slider.value, p=project(data,year);
    title.textContent=year===now?'Aujourd’hui':'Fin '+year;
    out.replaceChildren(el('h1',{textContent:eur(p.free)}),el('p',{textContent:'de liquidités disponibles'}),
      el('p',{textContent:'Encore bloqué : '+eur(p.blocked)}),el('p',{textContent:'Mensualités de prêts en cours : '+eur(p.monthly)}),
      ...p.rows.filter(r=>r.free).map(lineOf));
  };
  slider.oninput=draw;
  show(el('h1',{textContent:'Projection'}),el('p',{className:'err',textContent:'⚠️ Montants bruts : l’imposition à la sortie (impôt sur le revenu, prélèvements sociaux) n’est pas prise en compte.'}),title,slider,out,
    el('p',{textContent:'Estimation hors frais, retraits et inflation. Rendement et versements tels que saisis (zéro si vides). Les mensualités de prêts ne sont pas déduites.'}),
    btn('Retour',list,'alt'));
  draw();
}
function view(kind,a){
  show(...KINDS[kind].fields.filter(([k])=>a[k]).flatMap(([k,l])=>[el('label',{textContent:l}),el('textarea',{readOnly:true,rows:k==='note'||k==='adresse'?3:1,value:fmt(k,a[k])})]),btn('Retour',list));
}
function edit(kind,a){
  const inputs={}, K=KINDS[kind];
  const rows=K.fields.flatMap(([k,l])=>{
    if(k==='intitule'&&kind==='accounts'){inputs[k]=typeField(a?.[k]||'');return [el('label',{textContent:l}),...inputs[k].nodes]}
    if(k==='dispo'){
      inputs[k]=el('select',{},...['Disponible','Bloqué'].map(t=>el('option',{value:t,textContent:t})));
      inputs[k].value=dispoOf(a||{});return [el('label',{textContent:l}),inputs[k]];
    }
    const multi=k==='note'||k==='adresse';
    inputs[k]=el(multi?'textarea':'input',{value:a?.[k]||'',autocomplete:'off'});
    if(AMOUNTS.includes(k)||k==='taux')inputs[k].inputMode='decimal';
    if(DATES.includes(k))inputs[k].type='date';
    return [el('label',{textContent:l}),inputs[k]];
  });
  if(kind==='accounts'&&!a){const [sel]=inputs.intitule.nodes;sel.addEventListener('change',()=>{inputs.dispo.value=dispoOf({intitule:sel.value})})}
  show(el('h2',{textContent:a?'Modifier':K.neu}),el('p',{textContent:'Jamais de mot de passe, code ou numéro de carte.'}),...rows,
    btn('Enregistrer',async()=>{
      const n={id:a?.id||crypto.randomUUID(),maj:Date.now()};
      for(const [k] of K.fields)n[k]=inputs[k].value.trim();
      data[kind]=[...(data[kind]||[]).filter(x=>x.id!==n.id),n];await save();list();
    }),btn('Annuler',list,'alt'),
    ...(a?[btn('Supprimer',async()=>{
      if(!confirm('Supprimer ce '+K.one+' ?'))return;
      data.deleted[a.id]=Date.now();data[kind]=data[kind].filter(x=>x.id!==a.id);await save();list();
    },'alt')]:[]));
}
function exportAs(role){
  const p=pwInput('Mot de passe du fichier'), err=el('p',{className:'err'});
  const hint=role==='enfant'?'Fichier sans montants. Choisissez un mot de passe différent de celui des parents.':'Fichier complet, avec montants.';
  show(el('h2',{textContent:'Exporter'}),el('p',{textContent:hint+' '+RULE}),p,err,btn('Préparer le fichier',async()=>{
    if(!strong(p.value)){err.textContent=RULE;return}
    if(role==='enfant'&&p.value===pass){err.textContent='Choisissez un autre mot de passe que le vôtre.';return}
    const file=new File([await seal(role==='enfant'?forChild(data):data,p.value)],`coffre-${role}.txt`,{type:'text/plain'});
    show(el('h2',{textContent:'Fichier prêt'}),btn('Partager (AirDrop)',async()=>{
      if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch{}}
      else el('a',{href:URL.createObjectURL(file),download:file.name}).click();
    }),btn('Retour',list,'alt'));
  }),btn('Annuler',list,'alt'));
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)hiddenAt=Date.now();
  else if(data&&Date.now()-hiddenAt>60000)lock();
});
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();
lock();
