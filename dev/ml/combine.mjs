// Spojení pravidel a modelu (používá výsledky varianty both).
import fs from 'node:fs';import {decodeP,net,live,tape,IDS} from './lib.mjs';

import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)) + '/', ROOT = path.join(HERE, '../../'), DATA = HERE + 'data/';
const d=[0,1,2,3,4].flatMap(f=>JSON.parse(fs.readFileSync(DATA+`cv.both.${f}.json`)));
// parovani zpet na mereni: stejne poradi jako v cv
const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261),T=(x,f)=>hash(String(x.want))%5===f;
const src=[0,1,2,3,4].flatMap(f=>[...net.filter(x=>hash(x.group)%5===f&&x.bands.length),...live.filter(x=>T(x,f)&&x.bands.length),...tape.filter(x=>T(x,f))]);
if(src.length!==d.length||src.some((x,i)=>x.want!==d[i].want||x.bands.length!==d[i].P.length))throw new Error('nesedi parovani');
const mk=(a,h)=>src.map((x,i)=>{const P=d[i].P.map((p,j)=>{const q=p.map((v,k)=>Math.max(v,1e-4)**a*(IDS[k]===x.bands[j].rule?h:(1-h)/11)),t=q.reduce((s,v)=>s+v);return q.map(v=>v/t)});return P.length?decodeP(x,P):null});
const show=(name,pred)=>{for(const s of ['net','live','tape']){let ok=0,bad=0;const w=new Set(),g=new Set();src.forEach((x,i)=>{if(x.src!==s)return;const v=pred(i);if(v===null)return;v===x.want?ok++:bad++});process.stdout.write(`${s} ${ok}/${bad}   `)}console.log(name)};
console.log('spravne/spatne');show('pravidla (nyni)',i=>src[i].ohms);
for(const [a,h] of [[1,1/12],[1,.4],[1,.7],[.5,.7],[0,.7]]){const r=mk(a,h);for(const t of [.3,.5,.6,.7])show(`spojeni model^${a} pravidla ${h.toFixed(2)} prah ${t}`,i=>r[i]&&r[i].conf>=t?r[i].ohms:null)}
const r=mk(1,1/12);
show('jen kdyz se shodnou',i=>r[i]&&r[i].ohms===src[i].ohms?src[i].ohms:null);
for(const t of [.4,.5,.6])show(`pravidla; kdyz mlci, model prah ${t}`,i=>src[i].ohms??(r[i]&&r[i].conf>=t?r[i].ohms:null));
for(const [u,t] of [[.4,.5],[.5,.5],[.5,.6],[.6,.6]])show(`pravidla, model vetuje od ${u}, doplni od ${t}`,i=>{const o=src[i].ohms,m=r[i];if(o===null)return m&&m.conf>=t?m.ohms:null;return m&&m.ohms!==o&&m.conf>=u?null:o});
const eq=src.filter(x=>x.src==='net'&&!x.phys).length;console.log('cizi fotky: spatny pocet pruhu',eq,'z',src.filter(x=>x.src==='net').length);
