// Spojí naměřená data do data/all.json a vypíše jejich přehled.
import fs from 'node:fs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)) + '/', ROOT = path.join(HERE, '../../'), DATA = HERE + 'data/';

const d=[0,1,2,3,4,5].flatMap(i=>JSON.parse(fs.readFileSync(DATA+`ex.${i}.json`)));
fs.writeFileSync(DATA+'all.json',JSON.stringify(d));
const net=d.filter(x=>x.src=='net'),live=d.filter(x=>x.src=='live');
const eq=net.filter(x=>x.bands.length===x.truth.length);
console.log('net',net.length,'spravny pocet pruhu',eq.length,'z',new Set(eq.map(x=>x.id)).size,'rezistoru',new Set(eq.map(x=>x.group)).size,'fotek','live',live.length,'s 5 pruhy',live.filter(x=>x.bands.length==5).length,'4:',live.filter(x=>x.bands.length==4).length);
const m=(a,b)=>a.filter((v,i)=>v===b[i]).length;let f=0,r=0;
for(const x of eq){const a=x.bands.map(b=>b.rule),g=m(a,x.truth),h=m([...a].reverse(),x.truth);if(Math.abs(g-h)>=2){const fwd=x.cos>0;(g>h)===fwd?f++:r++;}}
console.log('smer podle ends sedi',f,'nesedi',r);
const c={};eq.forEach(x=>x.truth.forEach(b=>c[b]=(c[b]||0)+1));console.log(c);
console.log('baseline na eq: ok',eq.filter(x=>x.ohms===x.want).length,'spatne',eq.filter(x=>x.ohms&&x.ohms!==x.want).length,' na vsech ok',net.filter(x=>x.ohms===x.want).length,'spatne',net.filter(x=>x.ohms&&x.ohms!==x.want).length);
