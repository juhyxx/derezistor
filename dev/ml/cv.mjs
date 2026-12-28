// Učení a křížové ověření: node cv.mjs real|synth|both 0..4 (test jen na fotkách a odporech mimo učení).
import fs from 'node:fs';import {A,IDS,K,rng,feats,fwd,train,synth,toRows,decodeP,net,live,tape} from './lib.mjs';

import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)) + '/', ROOT = path.join(HERE, '../../'), DATA = HERE + 'data/';
const [variant,fold]=process.argv.slice(2),f=+fold,F=5,t0=Date.now();
const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261),ohmsF=v=>hash(String(v))%F;   // stejná hodnota (telefon i páska) je celá jen v učení, nebo jen v testu
const inTestN=x=>hash(x.group)%F===f, inTestL=x=>ohmsF(x.want)===f;
const r=rng(100+f);let rows=[];
const trN=net.filter(x=>x.phys&&!inTestN(x)),trL=live.filter(x=>!inTestL(x)),trT=tape.filter(x=>x.phys&&!inTestL(x));
if(variant!=='synth'){const cnt={};trL.forEach(x=>cnt[x.kind]=(cnt[x.kind]||0)+1);
  for(let q=0;q<3;q++){trN.forEach(x=>rows.push(...toRows(x,x.phys,1)));trL.forEach(x=>rows.push(...toRows(x,x.phys,Math.min(1,25/cnt[x.kind]))));trT.forEach(x=>rows.push(...toRows(x,x.phys,1)))}}
if(variant!=='real')for(let i=0;i<4500;i++){const x=synth(r);rows.push(...toRows(x,x.ids,variant==='synth'?1:.4))}
const nets=[1,2,3].map(s=>train(rows,{epochs:variant==='real'?14:9,seed:s*17+f}));
const P=x=>{const ps=feats(x).map(v=>nets.map(n=>fwd(n,v)));return ps.map(q=>Array.from({length:K},(_,k)=>q.reduce((s,p)=>s+p[k],0)/q.length))};
const out=[];for(const x of [...net.filter(inTestN),...live.filter(inTestL),...tape.filter(inTestL)]){const p=x.bands.length?P(x):[],d=p.length?decodeP(x,p):null;out.push({src:x.src,id:x.id??x.group,kind:x.kind,want:x.want,base:x.ohms,ml:d?.ohms??null,conf:d?.conf??0,P:p.map(q=>q.map(v=>+v.toFixed(4))),phys:x.phys,rule:x.bands.map(b=>b.rule),pred:p.map(q=>IDS[q.indexOf(Math.max(...q))])})}
fs.writeFileSync(DATA+`cv.${variant}.${f}.json`,JSON.stringify(out));console.log(variant,f,'radku',rows.length,((Date.now()-t0)/1000).toFixed(0)+'s');
