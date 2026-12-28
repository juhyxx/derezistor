// Společné: příznaky, malá neuronová síť, umělá data, nejpravděpodobnější platná hodnota.
import fs from 'node:fs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)) + '/', ROOT = path.join(HERE, '../../'), DATA = HERE + 'data/';
export const A=await import(ROOT+'analyzer.js');
export const IDS=A.COLORS.map(c=>c.id), K=IDS.length;
export function rng(seed){let s=seed>>>0;const u=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};u.n=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());return u}
const lab=A.rgbToLab, clampc=v=>Math.min(255,Math.max(0,v));
export function feats(x){ // vektor pro kazdy pruh, nezavisly na smeru cteni
  const B=lab(x.body), L=x.bands.map(b=>lab(b.rgb)), n=L.length;
  const dark=L.reduce((m,v)=>v[0]<m[0]?v:m), lite=L.reduce((m,v)=>v[0]>m[0]?v:m), ch=v=>Math.hypot(v[1],v[2]), sat=L.reduce((m,v)=>ch(v)>ch(m)?v:m);
  const mean=[0,1,2].map(k=>L.reduce((s,v)=>s+v[k],0)/n);
  return L.map(l=>[...l,l[0]-dark[0],l[1]-dark[1],l[2]-dark[2],...B,...dark,...lite,...sat,...mean,l[0]-B[0],l[1]-B[1],l[2]-B[2]].map(v=>v/40).concat([n===4?1:0, n>=5?1:0]));
}
export const NF=26;
// ---- MLP NF-32-24-12
const SZ=[NF,32,24,K];
export function init(r){return SZ.slice(1).map((o,i)=>({W:Float64Array.from({length:o*SZ[i]},()=>r.n()*Math.sqrt(2/SZ[i])*(i==2?.3:1)),b:new Float64Array(o)}))}
export function fwd(net,x,keep){let a=x;const as=[x];net.forEach((l,i)=>{const o=l.b.length,n=a.length,z=new Float64Array(o);for(let j=0;j<o;j++){let s=l.b[j];const q=j*n;for(let k=0;k<n;k++)s+=l.W[q+k]*a[k];z[j]=i<net.length-1&&s<0?0.05*s:s}a=z;as.push(a)});
  const m=Math.max(...a);let t=0;const p=Array.from(a,v=>Math.exp(v-m));p.forEach(v=>t+=v);for(let i=0;i<p.length;i++)p[i]/=t;return keep?[p,as]:p}
export function train(data,{epochs,seed,lr=2e-3,wd=1e-4}){ // data: [x,y,w]
  const r=rng(seed),net=init(r),m=net.map(l=>({W:new Float64Array(l.W.length),b:new Float64Array(l.b.length),vW:new Float64Array(l.W.length),vb:new Float64Array(l.b.length)})),g=net.map(l=>({W:new Float64Array(l.W.length),b:new Float64Array(l.b.length)}));
  const idx=data.map((_,i)=>i),bs=64,steps=epochs*Math.ceil(idx.length/bs);let t=0;
  for(let e=0;e<epochs;e++){for(let i=idx.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}
    for(let s=0;s<idx.length;s+=bs){g.forEach(q=>{q.W.fill(0);q.b.fill(0)});const e2=Math.min(idx.length,s+bs);
      for(let q=s;q<e2;q++){const [x0,y,w]=data[idx[q]],x=x0.map(v=>v+r.n()*0.03),[p,as]=fwd(net,x,true);let d=p.map((v,k)=>w*(v-(k===y?0.97:0.03/(K-1)))/(e2-s));
        for(let li=net.length-1;li>=0;li--){const a=as[li],n=a.length,G=g[li],l=net[li],nd=new Float64Array(n);for(let j=0;j<d.length;j++){const dj=d[j];G.b[j]+=dj;const o=j*n;for(let k=0;k<n;k++){G.W[o+k]+=dj*a[k];nd[k]+=dj*l.W[o+k]}}if(li>0)for(let k=0;k<n;k++)if(a[k]<0)nd[k]*=0.05;d=nd}}
      t++;const L=lr*0.5*(1+Math.cos(Math.PI*t/steps)),c1=1-0.9**t,c2=1-0.999**t;
      net.forEach((l,i)=>{for(const [P,Gd,M,V] of [[l.W,g[i].W,m[i].W,m[i].vW],[l.b,g[i].b,m[i].b,m[i].vb]])for(let k=0;k<P.length;k++){M[k]=.9*M[k]+.1*Gd[k];V[k]=.999*V[k]+.001*Gd[k]*Gd[k];P[k]-=L*(M[k]/c1/(Math.sqrt(V[k]/c2)+1e-8)+wd*P[k])}})}}
  return net}
// ---- umela data
const REF={black:[22,22,22],brown:[105,55,32],red:[175,28,38],orange:[228,108,30],yellow:[225,195,45],green:[45,135,65],blue:[30,65,175],violet:[105,55,145],gray:[122,122,122],white:[235,235,235],gold:[172,135,68],silver:[180,180,184]};
const lin=c=>(c/255)**2.2, srgb=v=>255*Math.max(0,Math.min(1,v))**(1/2.2);
export function synth(r){
  const beige=r()<.55,n=beige?4:(r()<.93?5:4),pick=a=>a[Math.floor(r()*a.length)],dig=IDS.slice(0,10),mul=['black','brown','red','orange','yellow','green','gold'];
  const ids=n===4?[pick(dig.slice(1)),pick(dig),pick(mul),r()<.9?'gold':'silver']:[pick(dig.slice(1)),pick(dig),r()<.6?'black':pick(dig),pick([...mul,'silver','blue']),r()<.75?'brown':pick(['red','gold','green','blue','violet'])];
  const body=(beige?[215,190,145]:r()<.8?[105,160,205]:[125,175,150]).map(v=>lin(clampc(v+r.n()*9)));
  // osvetleni pruhu vuci telu, zbarveni, odlesk okoli, rozmazani, gama telefonu
  const ex=Math.exp(r.n()*.45-(beige?0.1:.35)),wb=[0,1,2].map(()=>Math.exp(r.n()*.12)),mix=Math.max(0,r.n()*.12),veil=r()<.35?r()*.06:0,gam=Math.exp(r.n()*.15);
  const vt=[1+r.n()*.12,1+r.n()*.12,1+r.n()*.15];
  const bands=ids.map(id=>{const gl=r()<.15?r()*.12:0,mx=Math.min(.5,mix*(.6+.8*r())),j=1+r.n()*.12;return{rgb:REF[id].map((v,k)=>{let q=lin(clampc(v+r.n()*7))*ex*wb[k]*vt[k]*j;q=q*(1-mx)+body[k]*mx+veil+gl;return clampc(srgb(Math.max(0,q)**gam)+r.n()*2)})}});
  return{body:body.map(srgb),bands,ids}}
export const toRows=(x,ids,w)=>feats(x).map((f,i)=>[f,IDS.indexOf(ids[i]),w]);
// ---- nejpravdepodobnejsi platna hodnota (oba smery)
const LT4={gold:0,silver:-2},LT5={brown:0,red:-2.5,gold:-2.5,green:-3.5,blue:-4,violet:-4,gray:-6};
export function decodeP(x,P,{geo=.7}={}){const n=x.bands.length;if(n!==4&&n!==5)return null;
  if(n===5&&A.bodyKind(x.body)==='carbon film')return null;
  const c=x.bands.map(b=>b.c),w=x.bands.map(b=>b.w),W=x.len,vote=(a,b)=>!(a>0&&b>0)?0:a/b>1.12?1:b/a>1.12?-1:0,val=new Map();
  for(const rev of [false,true]){const Q=rev?[...P].reverse():P,cc=rev?c.map(v=>W-v).reverse():c,ww=rev?[...w].reverse():w;
    const g=geo*(vote(cc[n-1]-cc[n-2],cc[1]-cc[0])+vote(W-cc[n-1],cc[0])+vote(ww[n-1],ww[0]));
    const top=Q.map(p=>p.map((v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]).slice(0,4));
    const rec=(i,ids,s)=>{if(i===n){const T=n===4?LT4:LT5,tl=T[ids[n-1]];if(tl===undefined||ids[0]==='black')return;const d=A.decode(ids);if(!d||d.errors.length||!d.series||d.ohms<.1||d.ohms>1e8)return;
        const e12=n===5&&ids[0]==='brown'&&ids[4]==='brown'?(A.seriesOf(d.ohms)==='E12'?2.5:0)-(d.ohms>1e7?3:0):0;const q=Math.exp(s+tl+g+e12+(A.seriesOf(d.ohms)==='E96'?-1.5:0));const o=val.get(d.ohms)||{q:0,b:0};o.q+=q;if(q>o.b){o.b=q;o.ids=ids;o.rev=rev;o.s=s}val.set(d.ohms,o);return}
      for(const [p,k] of top[i])if(p>1e-4)rec(i+1,[...ids,IDS[k]],s+Math.log(p))};rec(0,[],0)}
  if(!val.size)return null;const rk=[...val].sort((a,b)=>b[1].q-a[1].q),tot=rk.reduce((s,v)=>s+v[1].q,0);
  return{ohms:rk[0][0],ids:rk[0][1].ids,rev:rk[0][1].rev,conf:rk[0][1].q/tot*Math.exp(rk[0][1].s/n)}}
export const all=JSON.parse(fs.readFileSync(DATA+'all.json','utf8'));
// odpory natočené telefonem: hodnota -> pruhy (10001 = 10 kΩ s 5 pruhy; 10 kΩ/5 pruhů a 200 Ω nejsou ověřené měřením)
const KN={6800:'blue gray black brown brown',22:'red red black gold brown',2000:'red black black brown brown',8200:'gray red black brown brown',47000:'yellow violet black red brown',10000:'brown black orange gold',10001:'brown black black red brown',200:'red black black black brown',330:'orange orange black black brown',10000000:'brown black blue gold'};
export const live=all.filter(x=>x.src==='live').map(x=>{const a=x.bands.map(b=>b.rule);let best=[];for(const[k,s]of Object.entries(KN)){const t=s.split(' ');if(t.length!==a.length)continue;for(const u of [t,[...t].reverse()]){const m=a.filter((v,i)=>v===u[i]).length;best.push([m,k,u])}}best.sort((p,q)=>q[0]-p[0]);const o=best[0];if(!o||o[0]<a.length-1)return null;const alt=best.find(b=>b[1]!==o[1]);if(alt&&alt[0]===o[0])return null;return{...x,phys:o[2],kind:o[1],want:+o[1]===10001?10000:+o[1]}}).filter(Boolean);
// pásky: směr pruhů (konce v tape.json ho neurčují) podle větší shody s přečtenými barvami
export const tape=all.filter(x=>x.src==='tape').map(x=>{let phys=null;if(x.bands.length===x.truth.length){const rv=[...x.truth].reverse(),m=t=>x.bands.filter((b,i)=>b.rule===t[i]).length,f=m(x.truth),r=m(rv);if(Math.max(f,r)>=3&&f!==r)phys=f>r?x.truth:rv}return{...x,phys}});
export const net=all.filter(x=>x.src==='net').map(x=>({...x,phys:x.bands.length===x.truth.length?(x.cos>0?x.truth:[...x.truth].reverse()):null}));
