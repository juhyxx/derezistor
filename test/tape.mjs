// Testy čtení na vlastních fotkách rezistorů na popsaných páskách (test/tape, správné hodnoty
// podle popisku pásky v test/tape.json). Čte se jako v aplikaci: čtvercová oblast kolem
// rezistoru, natočení neznámé; každý rezistor ve dvou natočeních fotky.
// Spuštění: node test/tape.mjs [-v] [filtr názvu]     (běží ve 4 procesech)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readPng } from './png.mjs';
const { readArea, rotCrop, formatOhms } = await import(process.env.ANALYZER || '../analyzer.js');

const self = fileURLToPath(import.meta.url), dir = path.dirname(self), cache = path.join(dir, '.cache', 'tape');
const args = process.argv.slice(2), verbose = args.includes('-v'), filter = args.find(a => !a.startsWith('-'));
const cases = JSON.parse(fs.readFileSync(path.join(dir, 'tape.json'), 'utf8')).filter(c => !filter || c.file.includes(filter));
const ROTATIONS = [0, 37], WORKERS = 4;       // natočení ve stupních

function read(im, c, rot) {
  const [[x0, y0], [x1, y1]] = c.ends.map(([x, y]) => [x * im.width, y * im.height]);
  const area = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.hypot(x1 - x0, y1 - y0) * 1.6 };
  const t = rot * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t);
  const sample = (cx, cy, l, ang, w, h) => {
    const dx = cx - area.cx, dy = cy - area.cy;
    return rotCrop(im, area.cx + dx * ct + dy * st, area.cy - dx * st + dy * ct, l, ang - t, w, h);
  };
  const r = readArea(sample, area);
  return { file: c.file, rot, want: formatOhms(c.ohms), got: r.result ? formatOhms(r.result.d.ohms) : null, bands: (r.res?.bands || []).map(b => ({ id: b.id, rgb: b.rgb.map(Math.round) })), body: r.res?.rawBody?.map(Math.round), sigma: r.res?.sigma };
}

if (process.send) {
  process.on('message', files => {
    const out = [];
    for (const f of files) {
      const png = path.join(cache, f.replace(/\.\w+$/, '.png')), jpg = path.join(dir, 'tape', f);
      if (!fs.existsSync(png) || fs.statSync(png).mtimeMs < fs.statSync(jpg).mtimeMs) execFileSync('sips', ['-s', 'format', 'png', jpg, '--out', png], { stdio: 'ignore' });
      const im = readPng(png);
      cases.forEach((c, i) => { if (c.file === f) for (const rot of ROTATIONS) out.push({ i, ...read(im, c, rot) }); });
    }
    process.send(out, () => process.exit());
  });
} else {
  fs.mkdirSync(cache, { recursive: true });
  const files = [...new Set(cases.map(c => c.file))];
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, k) => new Promise((done, fail) => {
    const p = fork(self, args);
    let got = null;
    p.on('message', m => { got = m; });
    p.on('exit', () => (got ? done(got) : fail(new Error('proces testu skončil bez výsledku'))));
    p.send(files.filter((_, i) => i % WORKERS === k));
  })));
  const all = parts.flat().sort((a, b) => a.i - b.i || a.rot - b.rot), total = [0, 0, 0];
  fs.writeFileSync(path.join(cache, 'results.json'), JSON.stringify(all));
  for (const f of files) {
    const s = [0, 0, 0];
    for (const r of all.filter(r => r.file === f)) {
      const k = r.got === r.want ? 0 : r.got ? 1 : 2;
      s[k]++; total[k]++;
      if (verbose && k) console.log('   ', f, r.rot + '°', r.want, '->', r.got || '-', r.bands.map(b => b.id).join('-'));
    }
    console.log(f.padEnd(12), 'ok', s[0], 'spatne', s[1], 'neprecteno', s[2]);
  }
  console.log('celkem', 'ok', total[0], 'spatne', total[1], 'neprecteno', total[2]);
}
