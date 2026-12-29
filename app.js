'use strict';
const KEY='coffre-v1', ITER=600000;
const FIELDS=[['banque','Banque'],['titulaire','Titulaire'],['intitule','Type de compte'],['numero','N° de compte'],['iban','IBAN'],['bic','BIC'],['adresse','Adresse de la banque'],['contact','Contact (nom, téléphone, e-mail)'],['note','Note libre'],['montant','Montant (€)']];
const RULE='20 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial.';
const strong=pw=>pw.length>=20&&[/\p{Ll}/u,/\p{Lu}/u,/\d/,/[^\p{L}\d]/u].every(r=>r.test(pw));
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
  return {role:'enfant',deleted:d.deleted,accounts:d.accounts.map(({montant,...a})=>a)};
}
// Fusion entre parents : la fiche modifiée en dernier l'emporte
function merge(mine,theirs){
  const deleted={...mine.deleted};
  for(const [id,t] of Object.entries(theirs.deleted||{})) deleted[id]=Math.max(t,deleted[id]||0);
  const by=new Map();
  for(const a of [...mine.accounts,...theirs.accounts]) if(!by.has(a.id)||a.maj>by.get(a.id).maj) by.set(a.id,a);
  return {role:mine.role,deleted,accounts:[...by.values()].filter(a=>!(deleted[a.id]>=a.maj))};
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
  const total=data.accounts.reduce((s,a)=>s+(parseFloat(String(a.montant||'').replace(/\s/g,'').replace(',','.'))||0),0);
  show(el('h1',{textContent:parent?'Nos comptes':'Les comptes'}),
    ...(parent?[el('p',{textContent:'Total : '+total.toLocaleString('fr-FR',{style:'currency',currency:'EUR'})}),btn('+ Ajouter un compte',()=>edit())]:[]),
    ...data.accounts.map(a=>btn([a.banque,a.intitule,a.titulaire].filter(Boolean).join(' · ')||'Sans nom',()=>parent?edit(a):view(a),'card')),
    ...(parent?[btn('Exporter pour l’autre parent',()=>exportAs('parent'),'alt'),btn('Exporter pour les enfants',()=>exportAs('enfant'),'alt')]:[]),
    btn('Importer une mise à jour',()=>pickFile(askImport),'alt'),btn('Verrouiller',lock,'alt'));
}
function view(a){
  show(...FIELDS.filter(([k])=>a[k]).flatMap(([k,l])=>[el('label',{textContent:l}),el('textarea',{readOnly:true,rows:k==='note'||k==='adresse'?3:1,value:a[k]})]),btn('Retour',list));
}
function edit(a){
  const inputs={};
  const rows=FIELDS.flatMap(([k,l])=>{
    const multi=k==='note'||k==='adresse';
    inputs[k]=el(multi?'textarea':'input',{value:a?.[k]||'',autocomplete:'off'});
    if(k==='montant')inputs[k].inputMode='decimal';
    return [el('label',{textContent:l}),inputs[k]];
  });
  show(el('h2',{textContent:a?'Modifier':'Nouveau compte'}),el('p',{textContent:'Jamais de mot de passe, code ou numéro de carte.'}),...rows,
    btn('Enregistrer',async()=>{
      const n={id:a?.id||crypto.randomUUID(),maj:Date.now()};
      for(const [k] of FIELDS)n[k]=inputs[k].value.trim();
      data.accounts=[...data.accounts.filter(x=>x.id!==n.id),n];await save();list();
    }),btn('Annuler',list,'alt'),
    ...(a?[btn('Supprimer',async()=>{
      if(!confirm('Supprimer ce compte ?'))return;
      data.deleted[a.id]=Date.now();data.accounts=data.accounts.filter(x=>x.id!==a.id);await save();list();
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
