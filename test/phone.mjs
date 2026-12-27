// Testy čtení na vlastních snímcích z iPhonu: výřezy těla rezistoru 240×100, jak je vidí
// aplikace (test/phone, správné hodnoty v test/phone.json podle pruhů viditelných na snímku).
// „phone“ jsou živé snímky z ladicího režimu, „bag“ rezistory v popsaných sáčcích, „none“ snímky bez rezistoru
// (stůl): na těch se nesmí přečíst nic.
// Spuštění: node test/phone.mjs [-v] [filtr názvu]
import fs from 'node:fs';
import { readPng } from './png.mjs';
const { analyzeDeblur, formatOhms } = await import(process.env.ANALYZER || '../analyzer.js');

const args = process.argv.slice(2), verbose = args.includes('-v'), filter = args.find(a => !a.startsWith('-'));
const cases = JSON.parse(fs.readFileSync(new URL('phone.json', import.meta.url), 'utf8'));
const sum = new Map();
for (const c of cases) {
  if (filter && !c.file.includes(filter)) continue;
  const { result, res } = analyzeDeblur(readPng(new URL('phone/' + c.file, import.meta.url)));
  const want = c.ohms === null ? null : formatOhms(c.ohms), got = result ? formatOhms(result.d.ohms) : null;
  const key = c.source.split(' ')[0].padEnd(6) + (want || '-').padEnd(8);
  const s = sum.get(key) || sum.set(key, [0, 0, 0]).get(key);
  s[got === want ? 0 : got ? 1 : 2]++;
  if (verbose && got !== want) console.log(c.file.padEnd(14), (want || '-').padEnd(8), (got || '-').padEnd(8), res.bands.map(b => b.id).join('-'));
}
const total = { phone: [0, 0, 0], bag: [0, 0, 0], none: [0, 0, 0] };
for (const [k, s] of sum) {
  console.log(k, 'ok', s[0], 'spatne', s[1], 'neprecteno', s[2]);
  s.forEach((n, i) => { total[k.trim().split(' ')[0]][i] += n; });
}
for (const [k, s] of Object.entries(total)) console.log('celkem', k.padEnd(6), 'ok', s[0], 'spatne', s[1], 'neprecteno', s[2]);
