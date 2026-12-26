// Testy čtení na fotkách rezistorů z internetu (test/images, popis v test/cases.json,
// autoři a licence fotek v test/images/ATTRIBUTION.md).
// Spuštění: node test/run.mjs [-v] [filtr]
// JPEG se převádí přes `sips` (macOS) do test/.cache. Každý rezistor se čte tak, jak by ho
// četla aplikace: čtvercová oblast kolem něj, natočení neznámé. Navíc se fotka otáčí
// o několik úhlů (čtení nesmí záviset na natočení).
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { readPng, writePng } from './png.mjs';
const { readArea, rotCrop, formatOhms } = await import(process.env.ANALYZER || '../analyzer.js');

const dir = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2), verbose = args.includes('-v'), dump = args.includes('-d');
const filter = args.find(a => !a.startsWith('-'));
const cases = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'));
const ROTATIONS = [0, 37, 90, 128];       // stupně

fs.mkdirSync(path.join(dir, '.cache'), { recursive: true });
const imgCache = new Map();
function load(file) {
  if (imgCache.has(file)) return imgCache.get(file);
  const png = path.join(dir, '.cache', file.replace(/\.\w+$/, '.png'));
  if (!fs.existsSync(png)) execFileSync('sips', ['-s', 'format', 'png', path.join(dir, 'images', file), '--out', png], { stdio: 'ignore' });
  const im = readPng(png);
  imgCache.set(file, im);
  return im;
}

const details = [];
let ok = 0, bad = 0, none = 0, locOk = 0, locN = 0, okGivenLoc = 0;
const perCase = [];
for (const c of cases) {
  if (filter && !c.file.includes(filter)) continue;
  const im = load(c.file);
  // konce těla rezistoru (zlomky šířky/výšky); oblast čtení = čtverec 1,6× délka těla
  const [[x0, y0], [x1, y1]] = c.ends;
  const bx0 = x0 * im.width, by0 = y0 * im.height, bx1 = x1 * im.width, by1 = y1 * im.height;
  const len = Math.hypot(bx1 - bx0, by1 - by0);
  const area = { cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2, size: len * 1.6 };
  const want = formatOhms(c.ohms);
  const got = [];
  for (const rot of ROTATIONS) {
    const t = rot * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t);
    // fotka otočená o rot kolem středu oblasti = vzorkování původní o -rot
    const sample = (cx, cy, l, ang, w, h) => {
      const dx = cx - area.cx, dy = cy - area.cy;
      return rotCrop(im, area.cx + dx * ct + dy * st, area.cy - dx * st + dy * ct, l, ang - t, w, h);
    };
    const r = readArea(sample, area);
    const v = r.result ? formatOhms(r.result.d.ohms) : null;
    // našel správné tělo? (souřadnice nálezu jsou v původní fotce)
    const tAng = Math.atan2(by1 - by0, bx1 - bx0);
    let lok = false;
    if (r.loc.body) {
      const b = r.loc.body, dx = b.cx - area.cx, dy = b.cy - area.cy;
      const fx = area.cx + dx * ct + dy * st, fy = area.cy - dx * st + dy * ct;   // zpět do původní fotky
      let da = Math.abs(((r.loc.ang - t - tAng) * 180 / Math.PI) % 180); da = Math.min(da, 180 - da);
      const dist = Math.hypot(fx - area.cx, fy - area.cy) / len, rl = b.len / len;
      lok = dist < 0.25 && da < 12 && rl > 0.6 && rl < 1.5;
      var why = lok ? '' : dist >= 0.25 ? 'mimo' : da >= 12 ? 'úhel' + Math.round(da / 15) * 15 : rl <= 0.6 ? 'krátké' : 'dlouhé';
    }
    locN++; if (lok) { locOk++; if (v === want) okGivenLoc++; }
    details.push({ id: c.id, rot, want, got: v, ids: r.result?.ids, lok, why: r.loc.body ? why : 'nic', read: r.res?.bands?.map(b => b.id), sigma: r.res?.sigma });
    if (v === want) ok++; else if (v) bad++; else none++;
    got.push((v === want ? 'ok' : v ? v : '-') + (lok ? '' : '*'));
    if (dump && rot === 0) {
      fs.mkdirSync(path.join(dir, '.cache', 'dump'), { recursive: true });
      const base = path.join(dir, '.cache', 'dump', c.file.replace(/\.\w+$/, '') + '_' + c.id);
      writePng(base + '_loc.png', r.loc.img);
      if (r.img) writePng(base + '_fine.png', r.img);
    }
    if (verbose && v !== want) console.log('   ', c.id, c.file, rot + '°', 'čteno', r.res?.bands?.map(b => b.id).join(' ') || '-', '=>', v);
  }
  perCase.push([c, got]);
  if (verbose || !got.every(g => g.startsWith('ok'))) console.log((got.every(g => g.startsWith('ok')) ? 'OK  ' : got.some(g => !/^(ok|-)\*?$/.test(g)) ? 'BAD ' : '--  ') + String(c.id).padEnd(4), want.padEnd(9), c.bands.join('-').padEnd(40), got.join(' '), c.file);
}
fs.writeFileSync(path.join(dir, '.cache', 'results.json'), JSON.stringify(details));
const n = ok + bad + none;
console.log(`\nnalezení těla: ${locOk}/${locN} (${Math.round(100 * locOk / locN)} %), z nich přečteno správně ${okGivenLoc} (${Math.round(100 * okGivenLoc / Math.max(1, locOk))} %)   (* = tělo nenalezeno správně)`);
console.log(`${perCase.length} rezistorů × ${ROTATIONS.length} natočení = ${n} čtení: správně ${ok} (${Math.round(100 * ok / n)} %), špatně ${bad} (${Math.round(100 * bad / n)} %), nepřečteno ${none}`);
