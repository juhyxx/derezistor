// Srovnání modelu s pravidly: node report.mjs real synth both
import fs from 'node:fs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)) + '/', ROOT = path.join(HERE, '../../'), DATA = HERE + 'data/';

for(const v of process.argv.slice(2)){const d=[0,1,2,3,4].flatMap(f=>JSON.parse(fs.readFileSync(DATA+`cv.${v}.${f}.json`)));
 for(const src of ['net','live','tape']){const q=d.filter(x=>x.src===src),e=q.filter(x=>x.phys);let n=0,a=0,b=0;e.forEach(x=>x.phys.forEach((t,i)=>{n++;a+=x.rule[i]===t;b+=x.pred[i]===t}));
  console.log(`\n${v} ${src}: cteni ${q.length} | barvy pravidla ${(100*a/n).toFixed(1)} % model ${(100*b/n).toFixed(1)} % | hodnota pravidla ok ${q.filter(x=>x.base===x.want).length} spatne ${q.filter(x=>x.base!==null&&x.base!==x.want).length}`);
  console.log('  model prah:ok/spatne '+[0,.2,.3,.4,.5,.6,.7,.8].map(t=>{const z=q.filter(x=>x.ml!==null&&x.conf>=t);return`${t}: ${z.filter(x=>x.ml===x.want).length}/${z.filter(x=>x.ml!==x.want).length}`}).join('  '))}}
