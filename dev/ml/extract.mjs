// Změří barvy pruhů na testovacích fotkách a na snímcích z telefonu (dev/debug.log.img).
import fs from 'node:fs'; 
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)) + '/', ROOT = path.join(HERE, '../../'), DATA = HERE + 'data/';
const LIVE = ROOT + 'dev/debug.log.img/';
const {readPng}=await import(ROOT+'test/png.mjs');
const {readArea,rotCrop,analyzeDeblur}=await import(ROOT+'analyzer.js');
const [I,N]=process.env.SHARD.split('/').map(Number), out=[];
const pack=(res,result)=>({bands:res.bands.map(b=>({rgb:(b.raw||b.rgb).map(v=>+v.toFixed(1)),rule:b.id,c:b.center,w:b.x1-b.x0+1})),body:res.bodyRgb,rawBody:res.rawBody,len:res.width,sigma:res.sigma,ohms:result?result.d.ohms:null,ids:result?.ids||null});
const cases=JSON.parse(fs.readFileSync(ROOT+'test/cases.json','utf8')).filter((_,i)=>i%N===I); const cache=new Map();
for(const c of cases){ if(c.file.startsWith('iphone_'))continue;
  let im=cache.get(c.file); if(!im){im=readPng(ROOT+'test/.cache/'+c.file.replace(/\.\w+$/,'.png'));cache.clear();cache.set(c.file,im);}
  const [[x0,y0],[x1,y1]]=c.ends,ax=x0*im.width,ay=y0*im.height,bx=x1*im.width,by=y1*im.height,len=Math.hypot(bx-ax,by-ay);
  const area={cx:(ax+bx)/2,cy:(ay+by)/2,size:len*1.6},tA=Math.atan2(by-ay,bx-ax);
  for(const rot of [0,37,90,128]){const t=rot*Math.PI/180,ct=Math.cos(t),st=Math.sin(t);
    const r=readArea((cx,cy,l,a,w,h)=>{const dx=cx-area.cx,dy=cy-area.cy;return rotCrop(im,area.cx+dx*ct+dy*st,area.cy-dx*st+dy*ct,l,a-t,w,h)},area);
    if(!r.res?.bodyHi)continue;
    const cos=Math.cos(r.loc.ang-t-tA);
    out.push({src:'net',group:c.file,id:c.id,rot,cos,truth:c.bands,want:c.ohms,...pack(r.res,r.result)});
  }}
// vlastní fotky na popsaných páskách (převede je test/tape.mjs)
const tape=JSON.parse(fs.readFileSync(ROOT+'test/tape.json','utf8')).map((c,i)=>({...c,i})).filter(c=>c.i%N===I);
for(const c of tape){let im=cache.get(c.file); if(!im){im=readPng(ROOT+'test/.cache/tape/'+c.file.replace(/\.\w+$/,'.png'));cache.set(c.file,im);}
  const [[x0,y0],[x1,y1]]=c.ends,ax=x0*im.width,ay=y0*im.height,bx=x1*im.width,by=y1*im.height,area={cx:(ax+bx)/2,cy:(ay+by)/2,size:Math.hypot(bx-ax,by-ay)*1.6};
  for(const rot of [0,37]){const t=rot*Math.PI/180,ct=Math.cos(t),st=Math.sin(t);
    const r=readArea((cx,cy,l,a,w,h)=>{const dx=cx-area.cx,dy=cy-area.cy;return rotCrop(im,area.cx+dx*ct+dy*st,area.cy-dx*st+dy*ct,l,a-t,w,h)},area);
    out.push({src:'tape',group:c.file,id:c.i,rot,truth:c.bands,want:c.ohms,...(r.res?.bodyHi?pack(r.res,r.result):{bands:[],ohms:null})});}}
for(const n of (fs.existsSync(LIVE)?fs.readdirSync(LIVE):[]).sort().filter((_,i)=>i%N===I)){let im;try{im=readPng(LIVE+n)}catch{continue}
  const r=analyzeDeblur(im); if(r.res?.bodyHi) out.push({src:'live',group:n,...pack(r.res,r.result)});}
fs.writeFileSync(DATA+`ex.${I}.json`,JSON.stringify(out));
