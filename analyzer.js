// Rozpoznání barevných pruhů rezistoru z výřezu obrazu (ImageData).
// Postup: profil barev napříč tělem -> barva těla -> úseky lišící se od těla = pruhy
// -> klasifikace barvy -> určení orientace -> výpočet hodnoty.

export const COLORS = [
  { id: 'black',  name: 'black',    css: '#111111', ref: [22, 22, 22],    digit: 0, mult: 1,    tc: 250 },
  { id: 'brown',  name: 'brown',    css: '#7a4520', ref: [100, 55, 30],   digit: 1, mult: 1e1,  tol: 1,    tc: 100 },
  { id: 'red',    name: 'red',      css: '#d32020', ref: [190, 35, 35],   digit: 2, mult: 1e2,  tol: 2,    tc: 50 },
  { id: 'orange', name: 'orange',   css: '#f07818', ref: [230, 115, 30],  digit: 3, mult: 1e3,  tc: 15 },
  { id: 'yellow', name: 'yellow',   css: '#f2d22a', ref: [230, 205, 45],  digit: 4, mult: 1e4,  tc: 25 },
  { id: 'green',  name: 'green',    css: '#20a040', ref: [35, 140, 65],   digit: 5, mult: 1e5,  tol: 0.5,  tc: 20 },
  { id: 'blue',   name: 'blue',     css: '#2050d0', ref: [35, 75, 180],   digit: 6, mult: 1e6,  tol: 0.25, tc: 10 },
  { id: 'violet', name: 'violet',   css: '#8a3cc0', ref: [120, 55, 155],  digit: 7, mult: 1e7,  tol: 0.1,  tc: 5 },
  { id: 'gray',   name: 'gray',     css: '#8a8a8a', ref: [128, 128, 128], digit: 8, mult: 1e8,  tol: 0.05, tc: 1 },
  { id: 'white',  name: 'white',    css: '#f4f4f4', ref: [238, 238, 238], digit: 9, mult: 1e9 },
  { id: 'gold',   name: 'gold',     css: '#c9a040', ref: [180, 145, 70],  mult: 0.1,  tol: 5 },
  { id: 'silver', name: 'silver',   css: '#c4c4cc', ref: [178, 178, 184], mult: 0.01, tol: 10 },
];
export const COLOR = Object.fromEntries(COLORS.map(c => [c.id, c]));

const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
const E96 = [100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130, 133, 137, 140, 143, 147, 150, 154, 158,
  162, 165, 169, 174, 178, 182, 187, 191, 196, 200, 205, 210, 215, 221, 226, 232, 237, 243, 249, 255, 261, 267, 274,
  280, 287, 294, 301, 309, 316, 324, 332, 340, 348, 357, 365, 374, 383, 392, 402, 412, 422, 432, 442, 453, 464, 475,
  487, 499, 511, 523, 536, 549, 562, 576, 590, 604, 619, 634, 649, 665, 681, 698, 715, 732, 750, 768, 787, 806, 825,
  845, 866, 887, 909, 931, 953, 976];

// ---------- barevné prostory ----------
function srgbToLinear(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function rgbToLab([r, g, b]) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// Klasifikace v LCh (světlost, sytost, odstín): rozhoduje hlavně odstín a sytost,
// světlost méně (pruhy bývají na fotce tmavší a jas se mění s osvětlením).
// Každá barva má i tmavší/světlejší variantu, jak ji typicky zachytí fotoaparát.
const REFS = {
  black: [[22, 22, 22]],
  brown: [[100, 55, 30], [120, 70, 45], [120, 50, 25]],
  red: [[190, 35, 35], [130, 20, 35], [160, 25, 45]],
  orange: [[230, 115, 30], [200, 90, 30]],
  yellow: [[230, 205, 45], [190, 170, 40]],
  green: [[35, 140, 65], [25, 100, 50]],
  blue: [[35, 75, 180], [25, 50, 130]],
  violet: [[120, 55, 155], [80, 40, 110]],
  gray: [[128, 128, 128]],
  white: [[238, 238, 238]],
  gold: [[180, 145, 70], [150, 115, 55]],
  silver: [[178, 178, 184]],
};
const W_L = 0.6, W_C = 1, W_H = 1;
function lch(rgb) {
  const [L, a, b] = rgbToLab(rgb);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}
function dLch(p, q) {
  let dh = Math.abs(p[2] - q[2]);
  if (dh > Math.PI) dh = 2 * Math.PI - dh;
  const dH = 2 * Math.sqrt(p[1] * q[1]) * Math.sin(dh / 2);
  return Math.hypot(W_L * (p[0] - q[0]), W_C * (p[1] - q[1]), W_H * dH);
}
const REF_LCH = Object.entries(REFS).flatMap(([id, list]) => list.map(rgb => ({ id, l: lch(rgb) })));

export function classify(rgb) {
  const p = lch(rgb);
  const best = new Map();
  for (const r of REF_LCH) {
    const d = dLch(p, r.l);
    if (!best.has(r.id) || d < best.get(r.id)) best.set(r.id, d);
  }
  const ranked = [...best].map(([id, d]) => ({ id, d })).sort((a, b) => a.d - b.d);
  return { id: ranked[0].id, alts: ranked.slice(1, 3).map(r => r.id), dist: ranked[0].d };
}

// ---------- profil ----------
// Pro každý sloupec vezme pixely ze středového pásu, zahodí odlesky (nejsvětlejší)
// a stíny (nejtmavší) a zbytek zprůměruje.
export function extractProfile(img, stripFrom = 0.3, stripTo = 0.7) {
  const { width: w, height: h, data } = img;
  const y0 = Math.floor(h * stripFrom), y1 = Math.max(y0 + 1, Math.ceil(h * stripTo));
  const n = y1 - y0;
  const lo = Math.floor(n * 0.1), hi = Math.max(lo + 1, Math.floor(n * 0.7));
  const prof = new Array(w);
  // typovaná pole místo malých polí na pixel (rychlejší, bez úklidu paměti)
  const lum = new Float32Array(n), idx = new Uint16Array(n);
  for (let x = 0; x < w; x++) {
    for (let k = 0; k < n; k++) {
      const i = ((y0 + k) * w + x) * 4;
      lum[k] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      idx[k] = k;
      // řazení vkládáním podle jasu (n je malé)
      let j = k;
      while (j > 0 && lum[idx[j - 1]] > lum[k]) { idx[j] = idx[j - 1]; j--; }
      idx[j] = k;
    }
    let r = 0, g = 0, b = 0;
    for (let k = lo; k < hi; k++) {
      const i = ((y0 + idx[k]) * w + x) * 4;
      r += data[i]; g += data[i + 1]; b += data[i + 2];
    }
    const c = hi - lo;
    prof[x] = [r / c, g / c, b / c];
  }
  // lehké vyhlazení
  const out = prof.map((_, x) => {
    let r = 0, g = 0, b = 0, c = 0;
    for (let k = -1; k <= 1; k++) {
      const p = prof[x + k];
      if (p) { r += p[0]; g += p[1]; b += p[2]; c++; }
    }
    return [r / c, g / c, b / c];
  });
  return out;
}

function otsu(values, bins = 64) {
  const max = Math.max(...values, 1);
  const hist = new Array(bins).fill(0);
  values.forEach(v => hist[Math.min(bins - 1, Math.floor((v / max) * bins))]++);
  const total = values.length;
  let sum = 0;
  hist.forEach((h, i) => (sum += i * h));
  let sumB = 0, wB = 0, best = 0, thr = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = i; }
  }
  return ((thr + 1) / bins) * max;
}

// Typické barvy těla rezistorů. Podle nejbližší (v chromatičnosti) se dorovná jas
// a mírně i vyvážení bílé.
const BODY_REFS = [
  [215, 190, 145],   // béžová (uhlíkové)
  [105, 160, 205],   // světle modrá (metalizované)
  [125, 175, 150],   // zelenkavá
];
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function bodyGain(body) {
  const chroma = c => { const s = c[0] + c[1] + c[2] || 1; return [c[0] / s, c[1] / s, c[2] / s]; };
  const cb = chroma(body);
  let ref = BODY_REFS[0], best = Infinity;
  for (const r of BODY_REFS) {
    const cr = chroma(r);
    const d = Math.hypot(cb[0] - cr[0], cb[1] - cr[1], cb[2] - cr[2]);
    if (d < best) { best = d; ref = r; }
  }
  const L = clamp(lum(ref) / Math.max(1, lum(body)), 0.6, 2.5);
  // Béžové tělo v hodně teplém světle: modrá složka skoro zmizí a jen zesvětlením by
  // z hnědé byla oranžová (10 kΩ se četlo jako 33 kΩ). Srovná se poměr červené a zelené.
  const [r, g, b] = body;
  if (ref[0] > ref[2] && r > 40 && b < 0.3 * r && g > 0.6 * r && g < 0.9 * r) {
    return [clamp(ref[0] / r, 0.6, 2.5), clamp(ref[1] / g, 0.6, 2.8), clamp(ref[2] / Math.max(1, b), 0.6, 2.5)];
  }
  // vyvážení bílé jen když je tělo opravdu podobné referenci
  const wb = best < 0.06;
  return [0, 1, 2].map(k => L * (wb ? clamp(ref[k] / Math.max(1, body[k]) / L, 0.8, 1.25) : 1));
}

// ---------- hlavní analýza ----------
// Rezistor nemusí ležet přesně uprostřed rámečku: zkusí se tři vodorovné pásy
// a vezme se ten, kde je tělo rezistoru nejlépe vidět.
const STRIPS = [0.5, 0.35, 0.65, 0.2, 0.8].map(c => [c - 0.12, c + 0.12]);

export function analyze(img, sigma = 0, strips = STRIPS) {
  return bestStrip(strips.map(([a, b]) => analyzeStrip(img, a, b, sigma)));
}
const bestStrip = list => list.reduce((m, r) => (r.score > m.score ? r : m));

// Odlesk svítilny bývá jen v části pásů a pruhy pod ním vyjdou bílé. Pásy proto hlasují:
// platí hodnota, na které se jich shodne nejvíc, při rovnosti ta z nejlepšího pásu.
// Když nejlepší pás čtení nedá, musí se shodnout aspoň dva jiné.
function voteStrips(list, base) {
  const votes = new Map();
  for (const res of list) {
    const result = interpret(res);
    if (!result) continue;
    const v = votes.get(result.key) || { n: 0, res, result };
    v.n++;
    if (res === base) { v.n += 0.5; v.res = res; v.result = result; }
    votes.set(result.key, v);
  }
  const [a, b] = [...votes.values()].sort((p, q) => q.n - p.n);
  return a && (a.res === base || (a.n >= 2 && !(b && b.n === a.n))) ? a : null;
}

// Studené světlo: iPhone se svítilnou občas nechá celý obraz domodra. Pozná se podle
// papíru, na kterém rezistor leží (horní a dolní okraj výřezu): bílý papír je pak světle
// modrý. Barvy se srovnají tak, aby byl papír zase neutrální. Hodně sytá modrá je spíš
// modrý podklad než nádech, ta se nesrovnává.
function paperCast({ width: w, height: h, data }) {
  const c = [[], [], []];
  for (let y = 0; y < h; y += 2) {
    if (y >= h * 0.1 && y < h * 0.9) continue;
    for (let x = 0; x < w; x += 3) for (let k = 0; k < 3; k++) c[k].push(data[(y * w + x) * 4 + k]);
  }
  const [r, g, b] = c.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
  return g >= 90 && g >= r && b >= g && b >= 1.3 * r && b <= 2.3 * r ? [r, g, b] : null;
}
function balance(img, paper) {
  const [r, g, b] = paper.map(srgbToLinear), data = new Uint8ClampedArray(img.data);
  [g / r, 1, g / b].forEach((gain, k) => {
    const lut = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * linearToSrgb(Math.min(1, srgbToLinear(i) * gain)));
    for (let i = k; i < data.length; i += 4) data[i] = lut[data[i]];
  });
  return { width: img.width, height: img.height, data, balanced: true };
}
// Na srovnaném obraze zůstává přes pruhy modrozelený závoj (odraz od lesklého laku), který
// z hnědé dělá černou nebo šedou. Je vidět na nejtmavším pruhu, pokud není sám teplý
// (hnědý), a odečte se ode všech.
function unveil(bands) {
  if (bands.length < 4) return;
  const cool = bands.filter(b => b.rgb[0] - b.rgb[1] < 15);
  if (!cool.length) return;
  const dark = cool.reduce((m, b) => (lum(b.rgb) < lum(m.rgb) ? b : m)).rgb;
  if (lum(dark) > 75) return;
  const veil = dark.map(v => 0.9 * srgbToLinear(v));
  for (const b of bands) {
    b.raw = b.rgb;
    b.rgb = b.rgb.map((v, k) => 255 * linearToSrgb(Math.max(0, srgbToLinear(v) - veil[k])));
    Object.assign(b, classify(b.rgb));
  }
}
// Zbylé záměny na srovnaném obraze (změřeno na snímcích z iPhonu 2026-12-28)
function refineBalanced(bands, body) {
  if (!bands.length) return;
  const beige = body[0] > body[2], dark = bands.reduce((m, b) => (lum(b.rgb) < lum(m.rgb) ? b : m));
  for (const b of bands) {
    const [r, g, bl] = b.rgb, L = lum(b.rgb);
    if (beige) {
      // černá pod odleskem je do zelena, šedá by byla neutrální (10 kΩ, ne 18 kΩ)
      if (b === dark && b.id === 'gray' && g - r >= 15 && L < 130) b.id = 'black';
      continue;
    }
    // tmavý teplý pruh je hnědý, šedá jde do modra (6,8 kΩ, ne 680 Ω)
    if (b !== dark && ['gray', 'black'].includes(b.id) && L < 75 && r - g >= 5 && r - bl >= 8) b.id = 'brown';
    if (L < 13 && r < 25 && bl < 80) b.id = 'black';
  }
}

// Záloha, když papír kolem není vidět. Studený obraz (modrý nádech): šedá a modrá vyjdou fialové
// a hnědá skoro černá, takže běžné čtení nic nedá. Nádech prozradí modré tělo, které má
// modré proti zelené mnohem víc než obvykle: modrá složka se ubere podle něj a čte se
// znovu. Platí jen 5 pruhů s hnědou tolerancí, na kterých se shodnou aspoň dva pásy.
const COLD = 1.6, BODY_BG = 1.28;           // poměr modré a zelené: mez nádechu, běžné tělo
function readCold(img, base) {
  const [r, g, b] = base.rawBody || [0, 0, 0];
  if (!g || r > g || b < COLD * g) return null;
  const f = BODY_BG * g / b;
  const list = STRIPS.map(([y0, y1]) => {
    const res = analyzeStrip(img, y0, y1, 0, extractProfile(img, y0, y1).map(p => [p[0], p[1], p[2] * f]));
    if (!refineCold(res.bands)) res.ok = false;
    return res;
  });
  const v = voteStrips(list, bestStrip(list));
  return v && v.n >= 2 && v.result.ids[4] === 'brown' ? v : null;
}
// Tmavé pruhy ve studeném obraze se poznají jen vzájemným porovnáním: hnědá má proti
// opravdu černé na stejném rezistoru červené zřetelně víc než zelené, červený násobitel má
// ten rozdíl asi dvojnásobný proti hnědé toleranci vedle něj, hnědý stejný (6,8 a 68 kΩ).
// Vrací false, když je to nerozhodné: radši nic než desetkrát jiná hodnota.
function refineCold(bands) {
  if (bands.length !== 5) return false;
  const warmth = b => b.rgb[0] - b.rgb[1];
  if (bands.some(b => b.id === 'black' && warmth(b) < 6)) {
    for (const b of bands) {
      if (b.id !== 'black' || warmth(b) < 6) continue;
      if (warmth(b) < 12) return false;
      b.id = 'brown';
    }
  }
  const warm = b => b.id === 'red' || b.id === 'brown';
  for (const [t, m] of [[bands[0], bands[1]], [bands[4], bands[3]]]) {
    if (!warm(t) || !warm(m) || Math.max(t.rgb[0], m.rgb[0]) >= 110) continue;
    const k = warmth(m) / Math.max(1, warmth(t));
    if (k > 1.2 && k < 1.8) return false;
    t.id = 'brown';
    m.id = k <= 1.2 ? 'brown' : 'red';
  }
  return true;
}

// Neostrý snímek: rozmazání slije úzké pruhy s tělem (na modrém těle je pak červená
// fialová, černá modrá, hnědá šedá). Když ostrý snímek nedá čtení, profil se doostří
// pro několik odhadů rozmazání (sigma v px výřezu) ve všech pásech. Doostření ale umí
// i „vyrobit“ špatnou hodnotu, proto se bere nejčastější čtení, a jen když vyšlo
// aspoň třikrát a víckrát než kterékoli jiné.
export const SIGMAS = [2, 3, 4, 5, 6, 7];
export function analyzeDeblur(img, deblur = true, sigmas = SIGMAS) {
  const paper = paperCast(img);
  if (paper) img = balance(img, paper);
  const list = STRIPS.map(([a, b]) => analyzeStrip(img, a, b)), base = bestStrip(list);
  const v0 = voteStrips(list, base);
  if (v0) return { res: v0.res, result: v0.result, base };
  if (!base.bodyHi || !deblur) return { res: base, result: null, base };
  const votes = new Map();
  for (const [a, b] of STRIPS) {
    const raw = extractProfile(img, a, b);
    for (const sg of sigmas) {
    const res = analyzeStrip(img, a, b, sg, raw), result = interpret(res);
    if (!result) continue;
    const v = votes.get(result.key) || { n: 0, res, result };
    v.n++;
    votes.set(result.key, v);
    }
  }
  const ranked = [...votes.values()].sort((p, q) => q.n - p.n);
  const best = ranked[0];
  // aspoň 3 shodná čtení (na fotkách z internetu 2 dávala moc špatných hodnot)
  if (best && best.n >= 3 && !(ranked[1] && ranked[1].n === best.n))
    return { res: best.res, result: best.result, base, votes: ranked.map(v => v.n) };
  const cold = img.balanced ? null : readCold(img, base);
  if (cold) return { res: cold.res, result: cold.result, base };
  return { res: base, result: null, base };
}

// ---------- hledání rezistoru v libovolném natočení ----------
// Oblast čtení je čtverec (area: střed cx, cy a strana size v px zdroje). Rezistor v ní
// může ležet jakkoli: zkoušejí se natočení po 15° (0–165°, směr čtení pozná orient()).
// V otočeném čtvercovém výřezu je tělo jen užší pruh, proto se hledá v hustých úzkých
// pásech. Nalezené tělo se pak vyřízne znovu, natěsno a v plném rozlišení (readBody).
// sample(cx, cy, len, ang, outW, outH) vrací ImageData otočeného výřezu: v aplikaci
// kreslením videa do canvasu, v testech rotCrop().
export const LOC_ANGLES = Array.from({ length: 12 }, (_, i) => i * 15 * Math.PI / 180);
export const LOC_W = 200;
const LOC_STRIPS = [];
for (let c = 0.1; c < 0.91; c += 0.05) LOC_STRIPS.push([c - 0.05, c + 0.05]);

// Okraje těla v otočeném výřezu: v každém sloupci těla (kde není pruh) se od pásu
// nahoru a dolů hledá konec barvy těla. Středy mezi okraji se proloží přímkou:
// její sklon je oprava natočení, výška ve středu těla je střed těla.
function bodyAxis(img, res) {
  const { width: w, height: h, data } = img, body = rgbToLab(res.rawBody);
  const y0 = Math.round(res.strip * h), xs = [], ms = [], th = [];
  const isBody = (x, y) => { const i = (y * w + x) * 4; return dE(rgbToLab([data[i], data[i + 1], data[i + 2]]), body) < 20; };
  const step = Math.max(1, Math.floor((res.bodyHi - res.bodyLo) / 40));
  const inBand = x => res.bands.some(b => x >= b.x0 - 2 && x <= b.x1 + 2);
  for (let x = res.bodyLo + step; x < res.bodyHi; x += step) {
    if (inBand(x) || !isBody(x, y0)) continue;
    let t = y0, b = y0, miss = 0;
    for (let y = y0 - 1; y >= 0 && miss < 3; y--) { if (isBody(x, y)) { t = y; miss = 0; } else miss++; }
    miss = 0;
    for (let y = y0 + 1; y < h && miss < 3; y++) { if (isBody(x, y)) { b = y; miss = 0; } else miss++; }
    xs.push(x); ms.push((t + b) / 2); th.push(b - t);
  }
  if (xs.length < 6) return null;
  // přímka metodou nejmenších čtverců, pak bez odlehlých bodů znovu
  const fit = (X, M) => {
    const n = X.length, mx = X.reduce((a, b) => a + b) / n, my = M.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sxy += (X[i] - mx) * (M[i] - my); sxx += (X[i] - mx) ** 2; }
    const sl = sxx ? sxy / sxx : 0;
    return { sl, at: x => my + sl * (x - mx) };
  };
  let f = fit(xs, ms);
  const err = xs.map((x, i) => Math.abs(ms[i] - f.at(x))), lim = Math.max(2, [...err].sort((a, b) => a - b)[Math.floor(err.length * 0.7)] * 1.5);
  const keep = xs.map((_, i) => err[i] <= lim);
  const X2 = xs.filter((_, i) => keep[i]), M2 = ms.filter((_, i) => keep[i]);
  if (X2.length >= 5) f = fit(X2, M2);
  const dAng = Math.atan(f.sl);
  if (Math.abs(dAng) > 0.35) return null;                 // víc než ~20° je spíš chyba měření
  return { dAng, midY: f.at((res.bodyLo + res.bodyHi) / 2), thick: [...th].sort((a, b) => a - b)[th.length >> 1] };
}

export function locateAt(sample, area, ang) {
  const img = sample(area.cx, area.cy, area.size, ang, LOC_W, LOC_W);
  const res = analyze(img, 0, LOC_STRIPS);
  if (!res.bodyHi) return { ang, res, img, score: res.score, body: null };
  const k = area.size / LOC_W;
  // přesné natočení podle horního a dolního okraje těla (po 15° je jen hrubé)
  const ax = bodyAxis(img, res), a0 = ang;          // a0 = natočení, ve kterém je výřez
  if (ax) ang += ax.dAng;
  // střed těla napříč podle pásu (střed mezi okraji posouvají odlesky a stíny)
  const midY = res.strip * LOC_W;
  const bx = ((res.bodyLo + res.bodyHi) / 2 - LOC_W / 2) * k, by = (midY - LOC_W / 2) * k;
  const body = {
    cx: area.cx + bx * Math.cos(a0) - by * Math.sin(a0),
    cy: area.cy + bx * Math.sin(a0) + by * Math.cos(a0),
    len: (res.bodyHi - res.bodyLo + 1) * k,
  };
  // Uživatel míří na rezistor: přednost má tělo blízko středu oblasti a přiměřeně
  // dlouhé (tělo přes skoro celou šířku čtverce je spíš pozadí než rezistor).
  const fill = (res.bodyHi - res.bodyLo + 1) / LOC_W;
  const d = Math.hypot(bx, by) / (area.size / 2);
  const prior = Math.max(0.2, 1 - 0.8 * d * d) * (fill > 0.9 ? 0.5 : fill < 0.2 ? 0.7 : 1);
  return { ang, res, img, body, score: res.score * prior };
}

export const FINE_W = 240, FINE_H = 100;
export function readBody(sample, body, ang, deblur = true) {
  const img = sample(body.cx, body.cy, body.len * 1.3, ang, FINE_W, FINE_H);
  return { img, ...analyzeDeblur(img, deblur) };
}

// celé čtení oblasti najednou (testy): všechna natočení, doladění ±5° a čtení těla
export function readArea(sample, area, angles = LOC_ANGLES) {
  let best = null;
  for (const a of angles) {
    const l = locateAt(sample, area, a);
    if (!best || l.score > best.score) best = l;
  }
  for (const d of [-5, 5]) {
    const l = locateAt(sample, area, best.ang + d * Math.PI / 180);
    if (l.score > best.score) best = l;
  }
  if (!best.body) return { loc: best, result: null };
  return { loc: best, ...readBody(sample, best.body, best.ang) };
}

// otočený výřez z ImageData (bilineárně), stejný jako cropRotated() v aplikaci:
// střed výřezu = (cx, cy), šířka výřezu = len px zdroje, natočení ang
export function rotCrop(src, cx, cy, len, ang, outW, outH) {
  const out = new Uint8ClampedArray(outW * outH * 4), { width: W, height: H, data } = src;
  const k = len / outW, c = Math.cos(ang), s = Math.sin(ang);
  for (let v = 0; v < outH; v++) for (let u = 0; u < outW; u++) {
    const dx = (u + 0.5 - outW / 2) * k, dy = (v + 0.5 - outH / 2) * k;
    const x = cx + dx * c - dy * s - 0.5, y = cy + dx * s + dy * c - 0.5;
    const o = (v * outW + u) * 4;
    out[o + 3] = 255;
    if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) continue;      // mimo obraz černá
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    for (let ch = 0; ch < 3; ch++) {
      const i = (y0 * W + x0) * 4 + ch;
      out[o + ch] = (data[i] * (1 - fx) + data[i + 4] * fx) * (1 - fy) + (data[i + W * 4] * (1 - fx) + data[i + W * 4 + 4] * fx) * fy;
    }
  }
  return { width: outW, height: outH, data: out };
}

// Richardson–Lucy dekonvoluce profilu (v lineárním světle) gaussovským jádrem.
// Kvůli rychlosti v polovičním rozlišení (rozmazání je hladké, pruhy mají ~15 px).
function deblurProfile(prof, sigma, iters = 25) {
  const W = prof.length, w = Math.floor(W / 2), sg = sigma / 2;
  const r = Math.ceil(sg * 2.5), k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-i * i / (2 * sg * sg)));
  const ks = k.reduce((a, b) => a + b);
  for (let i = 0; i < k.length; i++) k[i] /= ks;
  const conv = (f, o) => {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const j = x + i; s += f[j < 0 ? 0 : j >= w ? w - 1 : j] * k[i + r]; }
      o[x] = s;
    }
  };
  const out = prof.map(p => p.slice());
  const g = new Float32Array(w), f = new Float32Array(w), est = new Float32Array(w), ratio = new Float32Array(w), corr = new Float32Array(w);
  for (let c = 0; c < 3; c++) {
    for (let x = 0; x < w; x++)
      g[x] = Math.max(1e-4, (srgbToLinear(prof[2 * x][c]) + srgbToLinear(prof[2 * x + 1][c])) / 2);
    f.set(g);
    for (let it = 0; it < iters; it++) {
      conv(f, est);
      for (let x = 0; x < w; x++) ratio[x] = g[x] / Math.max(1e-5, est[x]);
      conv(ratio, corr);                       // jádro je souměrné
      for (let x = 0; x < w; x++) f[x] = Math.min(1, f[x] * corr[x]);
    }
    for (let X = 0; X < W; X++) {             // zpět na plné rozlišení (lineárně)
      const t = Math.min(w - 1, Math.max(0, (X - 0.5) / 2)), i = Math.floor(t), j = Math.min(w - 1, i + 1);
      out[X][c] = 255 * linearToSrgb(f[i] + (f[j] - f[i]) * (t - i));
    }
  }
  return out;
}
function linearToSrgb(v) {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

// Shluky podobných barev v profilu (hladově od nejhustšího).
function clusters(lab, w) {
  const step = Math.max(1, Math.floor(w / 100));
  const L = new Float32Array(w), A = new Float32Array(w), B = new Float32Array(w);
  for (let x = 0; x < w; x++) { L[x] = lab[x][0]; A[x] = lab[x][1]; B[x] = lab[x][2]; }
  const near = (i, j) => {                  // ΔE < 12, bez odmocniny
    const dl = L[i] - L[j], da = A[i] - A[j], db = B[i] - B[j];
    return dl * dl + da * da + db * db < 144;
  };
  const free = new Uint8Array(w).fill(1);
  const out = [];
  for (let k = 0; k < 4; k++) {
    let bestI = -1, bestC = 0;
    for (let i = 0; i < w; i += step) {
      if (!free[i]) continue;
      let c = 0;
      for (let j = 0; j < w; j += step) if (free[j] && near(i, j)) c++;
      if (c > bestC) { bestC = c; bestI = i; }
    }
    if (bestI < 0) break;
    const members = [];
    for (let j = 0; j < w; j++) if (free[j] && near(bestI, j)) { members.push(j); free[j] = 0; }
    if (members.length < w * 0.08) break;
    out.push({ seed: bestI, members });
  }
  return out;
}

// Tělo = shluk, který tvoří souvislý úsek přerušovaný jen pruhy (vysoké pokrytí
// svého rozsahu). Pozadí po stranách má rozsah přes celou šířku, ale díru uprostřed.
function pickBody(cl, lab, w) {
  let best = null;
  const minG = Math.max(2, Math.round(w * 0.01));
  for (const c of cl) {
    const m = c.members;
    const lo = m[Math.floor(m.length * 0.03)], hi = m[Math.min(m.length - 1, Math.floor(m.length * 0.97))];
    const span = hi - lo + 1;
    if (span < w * 0.12) continue;
    // mezery uvnitř rozsahu: tělo má několik úzkých (pruhy), pozadí jednu velkou (rezistor)
    const isM = new Uint8Array(w);
    for (const x of m) isM[x] = 1;
    let inSpan = 0, gaps = 0, bigGap = false, run = 0;
    for (let x = lo; x <= hi; x++) {
      if (isM[x]) {
        inSpan++;
        if (run) {
          if (run >= minG && run <= span * 0.25) gaps++;
          if (run > span * 0.3) bigGap = true;
          run = 0;
        }
      } else run++;
    }
    const coverage = inSpan / span;
    const structure = 0.4 + 0.6 * Math.min(gaps, 4) / 4;
    const dark = lab[c.seed][0] < 25 ? 0.5 : 1;          // tělo rezistoru nebývá skoro černé
    // dotýká se obou okrajů rámečku -> spíš pozadí (tělo ho vyplní celé jen výjimečně
    // a pak to platí pro všechny pásy stejně)
    const edges = lo < w * 0.03 && hi > w * 0.97 ? 0.6 : 1;
    const score = coverage * structure * Math.pow(span / w, 0.25) * dark * edges * (bigGap ? 0.4 : 1);
    if (!best || score > best.score) best = { ...c, lo, hi, coverage, score };
  }
  return best;
}

function analyzeStrip(img, stripFrom, stripTo, sigma = 0, raw = null) {
  let prof = raw ? raw.map(p => p.slice()) : extractProfile(img, stripFrom, stripTo);
  if (sigma > 0) prof = deblurProfile(prof, sigma);
  const w = prof.length;
  const lab = prof.map(rgbToLab);
  const none = { width: w, profile: prof, score: 0, ok: false, bands: [], bodyShare: 0 };

  const body = pickBody(clusters(lab, w), lab, w);
  if (!body) return none;
  const { lo, hi, members } = body;
  const rawBody = [0, 1, 2].map(k => members.reduce((s, j) => s + prof[j][k], 0) / members.length);

  // korekce expozice a vyvážení bílé podle známé barvy těla
  const gain = bodyGain(rawBody);
  for (let x = 0; x < w; x++) {
    prof[x] = prof[x].map((v, k) => Math.min(255, v * gain[k]));
    lab[x] = rgbToLab(prof[x]);
  }
  const bodyRgb = rawBody.map((v, k) => Math.min(255, v * gain[k]));
  const bodyLab = rgbToLab(bodyRgb);

  // vzdálenost každého sloupce od těla; práh podle šumu uvnitř těla
  const dist = lab.map(l => dE(l, bodyLab));
  const inside = dist.slice(lo, hi + 1);
  const med = [...inside].sort((a, b) => a - b)[Math.floor(inside.length / 2)];
  const thr = clamp(4 * med, 10, Math.max(10, Math.min(30, otsu(inside) * 0.6)));

  // úseky nad prahem jen uvnitř těla
  let runs = [];
  let start = -1;
  for (let x = lo; x <= hi + 1; x++) {
    const on = x <= hi && dist[x] > thr;
    if (on && start < 0) start = x;
    if (!on && start >= 0) { runs.push([start, x - 1]); start = -1; }
  }
  const len = hi - lo + 1;
  const minGap = Math.max(1, Math.round(len * 0.015));
  const merged = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && r[0] - last[1] <= minGap) last[1] = r[1];
    else merged.push([...r]);
  }
  const minW = Math.max(2, Math.round(len * 0.02));
  // pruh musí mít tělo z obou stran (úseky na kraji jsou konce těla / pozadí)
  runs = merged.filter(([a, b]) => b - a + 1 >= minW && a > lo && b < hi);

  let bands = runs.map(([a, b]) => {
    // barva ze středu pruhu (okraje bývají smíchané s tělem)
    const pad = Math.floor((b - a + 1) * 0.25);
    const xs = [];
    for (let x = a + pad; x <= b - pad; x++) xs.push(x);
    const rgb = [0, 1, 2].map(k => xs.reduce((s, x) => s + prof[x][k], 0) / xs.length);
    const strength = xs.reduce((s, x) => s + dist[x], 0) / xs.length;
    return { x0: a, x1: b, center: (a + b) / 2 - lo, rgb, strength, ...classify(rgb) };
  });

  // nejvýš 6 pruhů: ponechat nejvýraznější
  if (bands.length > 6) {
    const keep = new Set([...bands].sort((p, q) => q.strength - p.strength).slice(0, 6));
    bands = bands.filter(b => keep.has(b));
  }
  // Tři pruhy: čtvrtý (zlatý) na béžovém těle často nepřekročí práh, liší se od těla
  // jen málo. Hledá se znovu s nižším prahem mezi krajním pruhem a koncem těla.
  if (bands.length === 3) {
    const weak = weakEndBand(prof, dist, lo, hi, bands, thr, minW, len);
    if (weak) bands = weak.side < 0 ? [weak.band, ...bands] : [...bands, weak.band];
  }
  if (bands.length === 4 && isBluish(bodyRgb)) {
    const pale = paleBand(prof, lab, dist, bands, bodyLab, thr, minW);
    if (pale) bands = [...bands, pale].sort((p, q) => p.x0 - q.x0);
  }
  // Šest pruhů na modrém těle: jeden bývá navíc, stín na konci těla (čte se jako modrý
  // nebo šedý) nebo odlesk (stříbrný, bílý). Prozradí ho odstín těla; skutečná modrá je
  // posunutá do fialova a skutečná šedá je skoro bez barvy.
  if (bands.length === 6 && bodyKind(bodyRgb) === 'metal film') {
    const hue = rgb => { const [, a, b] = rgbToLab(rgb); return Math.atan2(b, a) * 180 / Math.PI; };
    const bh = hue(bodyRgb), tint = b => b.rgb[2] - b.rgb[0];
    const shade = b => (b.id === 'blue' && Math.abs(hue(b.rgb) - bh) < 18) || (b.id === 'gray' && tint(b) > 40);
    const glare = b => ['silver', 'white'].includes(b.id) && tint(b) > 80;
    const extra = [0, 5, 1, 2, 3, 4].find(k => glare(bands[k]) || ((k === 0 || k === 5) && shade(bands[k])));
    if (extra !== undefined) bands = bands.filter((_, k) => k !== extra);
  }
  if (img.balanced) unveil(bands);
  if (dehazeBands(bands, bodyRgb)) refineHazy(bands);
  else {
    unmixBands(bands, bodyRgb);
    refineBands(bands, bodyKind(bodyRgb) === 'metal film');
    refineByPlace(bands, bodyKind(bodyRgb) === 'metal film');
    if (bands.length === 5 && isBluish(bodyRgb)) refineBlueBody(bands);
  }
  if (img.balanced) refineBalanced(bands, bodyRgb);

  const plausible = bands.length >= 3 && bands.length <= 6;
  return {
    sigma, width: len, profile: prof, bodyRgb, rawBody, bodyLo: lo, bodyHi: hi, bodyShare: body.coverage,
    strip: (stripFrom + stripTo) / 2,
    threshold: thr, dist, bands, ok: plausible,
    // skóre pásu: jak dobře je vidět tělo + jak výrazné jsou pruhy
    score: body.score + (plausible ? 0.15 + Math.min(60, bands.reduce((t, b) => t + b.strength, 0) / bands.length) / 60 : 0),
  };
}

// Doladění barev v rámci jednoho rezistoru (podle měření na iPhonu se svítilnou):
// absolutní barva hnědé a červené se mezi rezistory a osvětlením překrývá, ale na
// stejném rezistoru je červená vždy „červenější“ (sytější, světlejší, odstín víc do
// purpurova) než hnědá.
export function _refine(bands, body) { if (body) unmixBands(bands, body); return refineBands(bands, bodyKind(body) === 'metal film'); }

// Rozmazaný obraz (třeba na stole s texturou) přimíchá do úzkých pruhů barvu těla:
// černá pak vyjde modročerná, hnědá šedá, červená fialová. Nejtmavší pruh by měl být
// skoro černý, takže z něj se odhadne podíl přimíchané barvy těla a odečte se
// ze všech pruhů. Strop 0,3 a bez zesvětlení (změřeno na snímcích z iPhonu).
function unmixBands(bands, body) {
  if (bands.length < 3 || !body) return;
  const Ls = bands.map(b => rgbToLab(b.rgb)[0]);
  const i = Ls.indexOf(Math.min(...Ls));
  if (Ls[i] > 40) return;
  const a = Math.min(0.3, ...[0, 1, 2].map(k => bands[i].rgb[k] / Math.max(1, body[k])));
  if (a < 0.03) return;
  // jen když po odečtení zbude opravdu černá (jinak je nejtmavší třeba hnědá)
  if (Math.max(...bands[i].rgb.map((v, k) => v - a * body[k])) > 40) return;
  // a když má nejtmavší pruh zřetelný nádech barvy těla (neutrálně tmavá je prostě černá)
  const lch = c => { const [, x, y] = rgbToLab(c); return [Math.hypot(x, y), Math.atan2(y, x) * 180 / Math.PI]; };
  const [dc, dh] = lch(bands[i].rgb), [bc, bh] = lch(body);
  const dHue = Math.abs(((dh - bh + 540) % 360) - 180);
  if (dc < 12 || bc < 12 || dHue > 45) return;
  for (const b of bands) {
    b.raw = b.rgb;
    b.rgb = b.rgb.map((v, k) => clamp(v - a * body[k], 0, 255));
    Object.assign(b, classify(b.rgb));
  }
}
// Závoj (odlesk na sáčku, protisvětlo) přičte ke všem barvám stejné světlo: černá je pak
// tmavě šedá, červená hnědá a hnědá černá. Když je nejtmavší pruh neutrální, ale zdaleka
// ne černý, je to černá se závojem: její světlo se odečte ode všech pruhů (lineárně)
// a jas se dorovná tak, aby tělo zůstalo stejně světlé.
function dehazeBands(bands, body) {
  // jen modré tělo s 5 pruhy (na béžových přibylo záměn hnědé za červenou)
  if (bands.length < 5 || !isBluish(body)) return false;
  const info = bands.map(b => { const [L, x, y] = rgbToLab(b.rgb); return { L, C: Math.hypot(x, y) }; });
  const k = info.reduce((m, v, i) => (v.L < info[m].L ? i : m), 0);
  if (info[k].L < 22 || info[k].L > 45 || info[k].C > 13) return false;
  const haze = bands[k].rgb.map(v => 0.92 * srgbToLinear(v)), bl = body.map(srgbToLinear);
  const f = lum(bl) / Math.max(0.05, lum(bl.map((v, i) => v - haze[i])));
  for (const b of bands) {
    b.raw = b.rgb;
    b.rgb = b.rgb.map((v, i) => 255 * linearToSrgb(clamp((srgbToLinear(v) - haze[i]) * f, 0, 1)));
    Object.assign(b, classify(b.rgb));
  }
  return true;
}
// modré tělo i v teplém světle, kde je skoro šedé (bodyKind je přísnější)
function isBluish(rgb) {
  const [L, a, b] = rgbToLab(rgb), h = Math.atan2(b, a) * 180 / Math.PI;
  return L > 35 && Math.hypot(a, b) >= 7 && h > -150 && h < -60;
}

// Barvy po odečtení závoje (změřeno na odporech v sáčcích): červená je sytá s odstínem
// do 48°, hnědá málo sytá s odstínem 48–95°; zlatá i vybledlá zůstává světlá a do žluta.
function refineHazy(bands) {
  bands.forEach((b, i) => {
    const [L, x, y] = rgbToLab(b.rgb), C = Math.hypot(x, y), h = Math.atan2(y, x) * 180 / Math.PI;
    if (L < 12 && C < 14) b.id = 'black';
    else if (L < 58 && C >= 18 && h > -20 && h < 48) b.id = 'red';
    else if (L < 58 && C >= 4 && C < 26 && h >= 40 && h < 95) b.id = 'brown';
    else if (['gray', 'silver', 'black'].includes(b.id) && b.rgb[0] - b.rgb[1] >= 20 && b.rgb[0] - b.rgb[2] >= 4) b.id = 'red';
    else if (L < 50 && b.rgb[2] >= b.rgb[0] - 4 && b.rgb[0] >= b.rgb[1] && b.rgb[2] - b.rgb[1] >= 16) b.id = 'violet';
    else if (L >= 55 && h >= 60 && h < 175 && b.rgb[0] >= b.rgb[2] && (C >= 18 || (i > 0 && i < bands.length - 1))) b.id = 'gold';
    else if (b.id === 'white' && i > 0 && i < bands.length - 1) b.id = 'silver';
  });
  // Krajní pruh nemůže být černý (první číslice není nula, černá tolerance není):
  // jeden takový je tmavá hnědá.
  if (bands.length === 5) {
    const ends = [bands[0], bands[4]].filter(b => b.id === 'black');
    if (ends.length === 1) ends[0].id = 'brown';
  }
}

// Stříbrný násobitel se od světle modrého těla skoro neliší a práh ho nenajde: zůstanou
// 4 pruhy s jednou velkou mezerou. V ní se hledá méně sytý světlý pruh s nižším prahem.
function paleBand(prof, lab, dist, bands, bodyLab, thr, minW) {
  const gaps = bands.slice(1).map((b, i) => ({ a: bands[i].x1 + 2, b: b.x0 - 2, w: b.x0 - bands[i].x1 }));
  const big = gaps.reduce((m, g) => (g.w > m.w ? g : m)), rest = gaps.filter(g => g !== big);
  if (big.w < 2 * Math.max(...rest.map(g => g.w))) return null;
  const chroma = l => Math.hypot(l[1], l[2]), bc = chroma(bodyLab), low = Math.max(5, thr * 0.35);
  let best = null, start = -1;
  for (let x = big.a; x <= big.b + 1; x++) {
    const on = x <= big.b && dist[x] > low && chroma(lab[x]) < 0.8 * bc && lab[x][0] > bodyLab[0] - 8;
    if (on && start < 0) start = x;
    if (!on && start >= 0) { if (!best || x - start > best[1] - best[0] + 1) best = [start, x - 1]; start = -1; }
  }
  if (!best || best[1] - best[0] + 1 < minW) return null;
  const mid = (best[0] + best[1]) / 2, pos = (mid - big.a) / (big.b - big.a);
  if (pos < 0.2 || pos > 0.8) return null;
  const xs = []; for (let x = best[0]; x <= best[1]; x++) xs.push(x);
  const rgb = [0, 1, 2].map(c => xs.reduce((t, k) => t + prof[k][c], 0) / xs.length);
  const strength = xs.reduce((t, k) => t + dist[k], 0) / xs.length;
  return { x0: best[0], x1: best[1], center: mid - (bands[0].x0 - bands[0].center + (bands[0].x1 - bands[0].x0) / 2), rgb, strength, weak: true, ...classify(rgb), id: 'silver' };
}
function weakEndBand(prof, dist, lo, hi, bands, thr, minW, len) {
  const low = Math.max(5, thr * 0.4), edge = Math.round(len * 0.04);
  let best = null;
  for (const side of [-1, 1]) {
    const from = side < 0 ? lo + edge : bands[bands.length - 1].x1 + 2;
    const to = side < 0 ? bands[0].x0 - 2 : hi - edge;
    let start = -1;
    for (let x = from; x <= to + 1; x++) {
      const on = x <= to && dist[x] > low;
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        const a = start, b = x - 1;
        start = -1;
        if (b - a + 1 < minW) continue;
        const pad = Math.floor((b - a + 1) * 0.25), xs = [];
        for (let k = a + pad; k <= b - pad; k++) xs.push(k);
        const strength = xs.reduce((t, k) => t + dist[k], 0) / xs.length;
        if (!best || strength > best.band.strength) {
          const rgb = [0, 1, 2].map(c => xs.reduce((t, k) => t + prof[k][c], 0) / xs.length);
          best = { side, band: { x0: a, x1: b, center: (a + b) / 2 - lo, rgb, strength, weak: true, ...classify(rgb) } };
        }
      }
    }
  }
  if (!best) return null;
  // Tolerance bývá na straně s větším okrajem a oddělená aspoň stejnou mezerou jako
  // ostatní pruhy mezi sebou; jinak je to spíš stín konce nebo odlesk.
  const c = bands.map(b => (b.x0 + b.x1) / 2), wc = (best.band.x0 + best.band.x1) / 2;
  const marginL = c[0] - lo, marginR = hi - c[2];
  if (best.side < 0 ? marginL < marginR : marginR < marginL) return null;
  const spacing = (c[2] - c[0]) / 2, gap = best.side < 0 ? c[0] - wc : wc - c[2];
  if (gap < 0.8 * spacing) return null;
  // slabý pruh na kraji je tolerance: teplý nebo nevýrazný odstín = zlatá
  const [L, a, b] = rgbToLab(best.band.rgb), h = Math.atan2(b, a) * 180 / Math.PI;
  if (best.band.id !== 'gold' && best.band.id !== 'silver') {
    if (h > 30 && h < 110 && L > 35) best.band.id = 'gold';
    else return null;
  }
  return best;
}

// Opravy podle místa pruhu, na které samotná barva nestačí.
function refineByPlace(bands, blueBody) {
  const n = bands.length, last = n - 1;
  const lab = b => { const [L, a, bb] = rgbToLab(b.rgb); return { L, C: Math.hypot(a, bb) }; };
  // Šedá pod teplým světlem svítilny vyjde zlatá nebo hnědá. Vedle krajní modré, zelené
  // nebo fialové (ta je první číslicí, ne tolerancí) ale zlatý násobitel být nemůže.
  if (n === 5) {
    for (const [end, i] of [[0, 1], [last, last - 1]]) {
      const b = bands[i], { L, C } = lab(b);
      if (['blue', 'green', 'violet'].includes(bands[end].id) && ['gold', 'brown'].includes(b.id) && L > 32 && C < 26) b.id = 'gray';
      // krajní zlatá nikdy není do zelena, to je šedá (8,2 kΩ)
      const e = bands[end];
      if (blueBody && e.id === 'gold' && e.rgb[1] > e.rgb[0] + 8) e.id = 'gray';
      // Když je na jednom konci jistě číslice, jsou na druhém násobitel a tolerance. Dva
      // stejné tmavě červené pruhy jsou spíš hnědé: ±1 % je běžná, ±2 % vzácná
      // (6,8 kΩ se četlo jako 68 kΩ).
      const t = bands[last - end], m = bands[last - i];
      if (blueBody && ['blue', 'green', 'violet', 'gray', 'yellow', 'orange'].includes(e.id) && t.id === 'red' && m.id === 'red' &&
          Math.max(t.rgb[0], m.rgb[0]) < 110 && Math.abs(t.rgb[0] - m.rgb[0]) < 25) t.id = m.id = 'brown';
    }
  }
  // Čtyři pruhy na modrém těle s vybledlou „zlatou“ na kraji: je to šedá a krajní modrý
  // pruh splynul s tělem (6,8 kΩ se četlo jako 11 Ω)
  if (n === 4 && blueBody) for (const i of [0, last]) if (bands[i].id === 'gold' && (lab(bands[i]).C < 26 || bands[i].rgb[1] > bands[i].rgb[0])) bands[i].id = 'gray';
  // 10 MΩ se četlo jako 30 MΩ: oranžová je mnohem jasnější než zlatá, hnědá jen o málo.
  // Jen s modrým násobitelem: hodnoty nad 10 MΩ jsou vzácné, kdežto třeba u 330 Ω by to
  // škodilo. U přesvícených snímků se to poznat nedá.
  const gold = n === 4 ? [0, last].find(i => bands[i].id === 'gold') : undefined;
  if (gold !== undefined) {
    const first = bands[last - gold];
    if (first.id === 'orange' && bands[gold ? 2 : 1].id === 'blue' && first.rgb[0] < 200 && first.rgb[0] < 1.35 * bands[gold].rgb[0]) first.id = 'brown';
  }
}

// Barvy pěti pruhů na modrém těle, změřené na rezistorech s popsanou hodnotou (test/tape).
// Lak pruhů je tmavší a posunutý proti učebnicovým barvám: žlutá je žlutozelená, fialová
// skoro modrá, oranžová tmavá jako hnědá a bílá do modra.
function refineBlueBody(bands) {
  bands.forEach((b, i) => {
    const [r, g, bl] = b.rgb, L = rgbToLab(b.rgb)[0], inner = i > 0 && i < 4;
    // žlutá má červené přes polovinu zelené (nebo je aspoň hodně světlá), zelená do 0,42
    if (['yellow', 'green'].includes(b.id)) b.id = r > 0.5 * g || (g > 140 && r > 0.36 * g && bl < 0.75 * g) ? 'yellow' : 'green';
    // modrá má zelené zřetelně víc než červené, fialová skoro stejně nebo míň
    else if (['blue', 'violet'].includes(b.id) && bl > 1.3 * Math.max(r, g)) b.id = g - r > 0.21 * bl ? 'blue' : 'violet';
    else if (['red', 'brown', 'gray', 'gold'].includes(b.id) && r >= 105 && g >= 0.4 * r && g <= 0.7 * r && g - bl >= 8) b.id = 'orange';
    // vybledlá oranžová (neostrý nebo lesklý okraj); hnědá takhle světlá nebývá
    else if ((['red', 'brown'].includes(b.id) || (b.id === 'gray' && !inner)) && r >= 98 && g >= 0.62 * r && g <= 0.78 * r && g - bl >= -2) b.id = 'orange';
    else if (b.id === 'silver' && inner && L >= 80) b.id = 'white';
    // tmavá, ale sytá a do purpurova: červená (2,2 kΩ); sytá hnědá má modré nejmíň
    else if (b.id === 'brown' && r - g >= 60 && bl - g >= 8) b.id = 'red';
  });
  // Krajní pruh nemůže být černý (první číslice není nula, černá tolerance není): je to
  // tmavá hnědá (27 kΩ).
  const ends = [bands[0], bands[4]].filter(b => b.id === 'black');
  if (ends.length === 1) ends[0].id = 'brown';
  // Červený násobitel vedle hnědé tolerance vyjde taky hnědý (39 kΩ, 68 kΩ). Proti ní je
  // ale sytější a jde do purpurova (modré víc než zelené), hnědá ne.
  for (const [t, m] of [[bands[0], bands[1]], [bands[4], bands[3]]]) {
    const [r, g, bl] = m.rgb;
    if (t.id === 'brown' && m.id === 'brown' && r - g > 1.3 * (t.rgb[0] - t.rgb[1]) &&
        ((r >= 60 && bl - g >= 5) || (r >= 50 && bl - g >= 12))) m.id = 'red';
  }
}

function refineBands(bands, blueBody = false) {
  const info = bands.map(b => {
    const [L, a, bb] = rgbToLab(b.rgb);
    return { L, C: Math.hypot(a, bb), h: Math.atan2(bb, a) * 180 / Math.PI };
  });
  // černá: tmavá a skoro bez barvy. Velmi tmavá, ale sytá je hnědá/červená (ostrý
  // snímek se svítilnou: hnědá [75,9,9] má L 14, ale C 35; černé mají C do 11).
  // (L < 48 při malé sytosti: černá pod odleskem vychází i světlá, šedá má L ~55+)
  const isBlack = info.map(({ L, C }) => (L < 32 && C < (L < 15 ? 18 : 14)) || (L < 48 && C < 12));
  // Podexponovaný snímek na modrém těle: hnědá i šedá vyjdou skoro černé. Když je na
  // rezistoru ještě zřetelně černější pruh, porovnají se s ním: hnědá má navíc červenou
  // složku, šedá je světlejší. Zlatá vyjde šedá, ale do žluta (šedá by byla do modra).
  const darkBrown = bands.map(() => false);
  if (blueBody && bands.length) {
    const k = info.reduce((m, v, i) => (v.L < info[m].L ? i : m), 0), warmth = b => b.rgb[0] - b.rgb[1];
    const hasBlack = info[k].L < 18 && warmth(bands[k]) < 6;
    bands.forEach((b, i) => {
      const { L, C, h } = info[i];
      if (b.id === 'gray' && C >= 13 && h > 60 && h < 120) b.id = 'gold';
      // zlatá pod odleskem je skoro bez barvy, ale modré složky má pořád nejmíň
      // (šedá a stříbrná mají zelenou a modrou stejnou nebo jdou do modra)
      const [r, g, bl] = b.rgb;
      if (r - bl >= 14 && g - bl >= 10 && (b.id === 'gray' || b.id === 'silver' || (b.id === 'brown' && L > 50))) b.id = 'gold';
      // tmavá oranžová vypadá jako zlatá, ale zelené má mnohem míň (330 Ω se četlo 10 Ω)
      if (bands.length >= 5 && b.id === 'gold' && g < 0.8 * r && C > 28) b.id = 'orange';
      if (!hasBlack || i === k) return;
      if (L < 42 && C >= 6 && C < 22 && h > -40 && h < 80 && warmth(b) >= 12) { darkBrown[i] = true; isBlack[i] = false; }
      else if ((b.id === 'black' || isBlack[i]) && L > info[k].L + 18) { b.id = 'gray'; isBlack[i] = false; }
    });
  }
  bands.forEach((b, i) => { if (isBlack[i]) b.id = 'black'; if (darkBrown[i]) b.id = 'brown'; });
  // Světlá hnědá na béžovém těle vyjde oranžová. Vedle opravdu oranžové je ale zřetelně
  // tmavší (10 kΩ se četlo jako 30 kΩ).
  const orange = bands.map((_, i) => i).filter(i => bands[i].id === 'orange');
  if (!blueBody && orange.length > 1) {
    const top = Math.max(...orange.map(i => info[i].L));
    orange.forEach(i => { if (info[i].L < top - 18) bands[i].id = 'brown'; });
  }
  // teplé tmavší pruhy (kandidáti na hnědou / červenou), i když vyšly jako černá
  const warm = bands.map((_, i) => i).filter(i => {
    const { L, C, h } = info[i];
    // hnědá bývá po doostření neostrého snímku do žluta (odstín až ~80°)
    return !isBlack[i] && !darkBrown[i] && C >= 14 && L < 50 && h > -30 && h < 80 &&
      ['red', 'brown', 'violet', 'black'].includes(bands[i].id);
  });
  if (!warm.length) return;
  // vedle tmavě hnědé je červená zřetelně sytější
  const refC = Math.max(0, ...info.filter((_, i) => darkBrown[i]).map(v => v.C));
  if (refC) {
    warm.forEach(i => { bands[i].id = info[i].C > 1.8 * refC ? 'red' : 'brown'; });
    return;
  }
  const redness = i => info[i].C - 0.8 * info[i].h + info[i].L;
  const sorted = warm.map(i => [redness(i), i]).sort((p, q) => p[0] - q[0]);
  let gap = 0, at = -1;
  for (let k = 0; k + 1 < sorted.length; k++) {
    const d = sorted[k + 1][0] - sorted[k][0];
    if (d > gap) { gap = d; at = k; }
  }
  // rozdělení podle největší mezery, ale výrazně červený pruh (fotky z internetu:
  // červená 63–120, hnědá 11–52) zůstane červený a výrazně hnědý hnědý
  if (gap > 15) sorted.forEach(([v, i], k) => (bands[i].id = v > 62 ? 'red' : v < 35 ? 'brown' : k <= at ? 'brown' : 'red'));
  else sorted.forEach(([v, i]) => { const id = bands[i].id; bands[i].id = v > 62 ? 'red' : v < 35 ? 'brown' : id === 'red' || id === 'brown' ? id : v > 50 ? 'red' : 'brown'; });
}

// ---------- dekódování ----------
export function layout(n) {
  // role pruhů pro daný počet
  if (n === 3) return ['d', 'd', 'm'];
  if (n === 4) return ['d', 'd', 'm', 't'];
  if (n === 5) return ['d', 'd', 'd', 'm', 't'];
  if (n === 6) return ['d', 'd', 'd', 'm', 't', 'c'];
  return [];
}

export function allowedFor(role) {
  if (role === 'd') return COLORS.filter(c => c.digit !== undefined).map(c => c.id);
  if (role === 'm') return COLORS.filter(c => c.mult !== undefined).map(c => c.id);
  if (role === 't') return COLORS.filter(c => c.tol !== undefined).map(c => c.id);
  if (role === 'c') return COLORS.filter(c => c.tc !== undefined).map(c => c.id);
  return COLORS.map(c => c.id);
}

export function decode(ids) {
  const n = ids.length;
  const roles = layout(n);
  if (!roles.length || ids.some(id => !id)) return null;
  const errors = [];
  let mant = 0, digits = 0, mult = 1, tol = 20, tc = null;
  ids.forEach((id, i) => {
    const c = COLOR[id];
    const role = roles[i];
    if (role === 'd') {
      if (c.digit === undefined) errors.push(`band ${i + 1} cannot be ${c.name}`);
      mant = mant * 10 + (c.digit ?? 0); digits++;
    } else if (role === 'm') mult = c.mult;
    else if (role === 't') {
      if (c.tol === undefined) errors.push(`${c.name} is not a tolerance color`);
      else tol = c.tol;
    } else if (role === 'c') tc = c.tc ?? null;
  });
  const ohms = Number((mant * mult).toPrecision(6));
  const series = digits === 2 ? (E24.includes(mant) ? 'E24' : null)
    : (E96.includes(mant) ? 'E96' : (mant % 10 === 0 && E24.includes(mant / 10) ? 'E24' : null));
  return { ohms, tol, tc, mant, series, errors };
}

// Nejužší běžná řada, do které hodnota patří (E12 je část E24): jen pro zobrazení.
export function seriesOf(ohms) {
  const m3 = Math.round(ohms / 10 ** (Math.floor(Math.log10(ohms) + 1e-9) - 2)), m2 = m3 / 10;
  return E12.includes(m2) ? 'E12' : E24.includes(m2) ? 'E24' : E96.includes(m3) ? 'E96' : null;
}

function orientationScore(ids, centers, width, widths) {
  const n = ids.length;
  const roles = layout(n);
  let s = 0;
  ids.forEach((id, i) => {
    const c = COLOR[id];
    if (roles[i] === 'd' && c.digit === undefined) s -= 10;
    if (roles[i] === 't' && c.tol === undefined) s -= 6;
    if (roles[i] === 'c' && c.tc === undefined) s -= 4;
  });
  if (ids[0] === 'black') s -= 3;
  const tIdx = roles.indexOf('t');
  // Zlatá/stříbrná tolerance je typická pro 4 pruhy. U přesných 5–6pruhových bývá
  // hnědá (1 %) nebo červená (2 %); stříbrná je vzácná a šedá (0,05 %) skoro nikdy,
  // navíc se šedý pruh s odleskem snadno přečte jako stříbrný.
  if (tIdx >= 0) {
    const t = ids[tIdx];
    if (n <= 4) { if (t === 'gold' || t === 'silver') s += 4; }
    // Hnědá je zdaleka nejčastější: část rezistorů má oba konce souměrné a okraje i šířky
    // pruhů pak rozhodují jen šumem (2 kΩ 1 % se četl odzadu jako 110 Ω 2 %).
    // Proto proti jiné toleranci přebije dvě vodítka geometrie, ale ne všechna tři.
    else s += ({ brown: 7, red: 0.5, gold: 0.5, gray: -1 })[t] || 0;
  }
  // Geometrie konců (změřeno na skutečných rezistorech): pruh tolerance bývá širší (89 %),
  // dál od konce těla (82 %) a oddělený větší mezerou (79 %). Každé vodítko hlasuje.
  if (tIdx > 0 && centers && centers.length === n) {
    // u 5–6 pruhů bývají konce skoro souměrné, malý rozdíl je jen šum měření
    const lim = n >= 5 ? 1.15 : 1.05;
    const vote = (tolSide, firstSide) => {
      if (!(tolSide > 0 && firstSide > 0)) return 0;
      const r = tolSide / firstSide;
      return r > lim ? 1 : r < 1 / lim ? -1 : 0;
    };
    const last = n - 1;
    s += 1.5 * vote(centers[tIdx] - centers[tIdx - 1], centers[1] - centers[0]);
    if (width) s += 1.5 * vote(width - centers[last], centers[0]);
    if (widths && widths.length === n) s += 1.5 * vote(widths[last], widths[0]);
  }
  const d = decode(ids);
  if (d && d.series) s += 2;
  // Hnědá na obou koncích: oba směry dají platnou hodnotu a geometrie konců se mezi
  // výrobci liší. Hodnoty z řady E12 jsou mnohem běžnější (1 kΩ, ne 110 Ω; 1,2 kΩ, ne
  // 11 kΩ) a nad 10 MΩ se rezistory skoro nevyskytují (15 kΩ, ne 12 MΩ).
  if (d && n === 5 && ids[0] === 'brown' && ids[4] === 'brown') {
    if (E12.includes(d.mant / 10)) s += 6;
    if (d.ohms > 10e6) s -= 4;
  }
  // nemožná hodnota (interpret() by ji zahodil) = čte se z opačného konce
  if (d && (d.ohms < 0.1 || d.ohms > 100e6)) s -= 10;
  return s;
}

// vrací pořadí čtení (zleva doprava nebo obráceně)
// stříbrná nemůže být číslice: na místě číslice je to šedá (vypadají skoro stejně)
function fixRoles(ids) {
  const roles = layout(ids.length);
  // a zlatá u 5 pruhů je na místě číslice oranžová
  return ids.map((id, i) => (roles[i] === 'd' && id === 'silver' ? 'gray'
    : ids.length === 5 && roles[i] === 'd' && id === 'gold' ? 'orange'
    // fialový násobitel by u 5 pruhů dal přes 1 GΩ: je to rozmazaná červená na modrém těle
    : ids.length === 5 && roles[i] === 'm' && id === 'violet' ? 'red'
    : id));
}

export function orient(ids, centers, width, widths) {
  const fwd = fixRoles(ids);
  const rev = fixRoles([...ids].reverse());
  const revC = centers ? centers.map(c => width - c).reverse() : null;
  const revW = widths ? [...widths].reverse() : null;
  // zlatá nebo stříbrná na místě číslice je špatně přečtená oranžová / šedá,
  // ale spíš se čte z druhé strany
  const swaps = seq => (seq.length === 5 ? 3 * seq.slice(0, 3).filter(id => id === 'gold' || id === 'silver').length : 0);
  const a = orientationScore(fwd, centers, width, widths) - swaps(ids);
  const b = orientationScore(rev, revC, width, revW) - swaps([...ids].reverse());
  return b > a ? { ids: rev, reversed: true } : { ids: fwd, reversed: false };
}

export function formatOhms(v) {
  const units = [[1e9, 'GΩ'], [1e6, 'MΩ'], [1e3, 'kΩ'], [1, 'Ω']];
  for (const [f, u] of units) {
    if (v >= f || f === 1) {
      const num = (v / f).toLocaleString('en-US', { maximumFractionDigits: 3 });
      return `${num} ${u}`;
    }
  }
}
export function formatTol(t) {
  return `±${t.toLocaleString('en-US')}%`;
}

// Ostrost: průměrná šířka přechodu tělo → pruh v profilu (v pixelech výřezu, menší =
// ostřejší). Ostrý obraz má přechod na pár pixelů, rozmazaný se rozteče do šířky.
// Vrací null, když nejsou pruhy, na kterých by se dalo měřit.
export function edgeWidth(res) {
  if (!res || !res.bands || res.bands.length < 2 || !res.dist) return null;
  const d = res.dist, ws = [];
  for (const b of res.bands) {
    if (!(b.strength > 0)) continue;
    for (const [e, dir] of [[b.x0, 1], [b.x1, -1]]) {
      let slope = 0;
      for (let x = Math.max(1, e - 4); x <= Math.min(d.length - 2, e + 4); x++)
        slope = Math.max(slope, dir * (d[x + 1] - d[x - 1]) / 2);
      if (slope > 0) ws.push(Math.min(20, b.strength / slope));
    }
  }
  if (ws.length < 3) return null;
  ws.sort((p, q) => p - q);
  return ws[Math.floor(ws.length / 2)];
}

// z nalezených pruhů hodnota, nebo null když čtení nedává smysl
export function interpret(res) {
  const n = res.bands.length;
  if (!res.ok || n < 3 || n > 6) return null;
  // Rozmazaný obraz: „pruhy“ bývají jen odstíny těla a odlesky (modrá, šedá, stříbrná
  // na modrém těle). Když se barvou podobá tělu víc pruhů, čtení se zahodí.
  if (res.bodyRgb) {
    const bodyId = classify(res.bodyRgb).id, bl = rgbToLab(res.bodyRgb);
    const like = res.bands.filter(b => {
      const l = rgbToLab(b.raw || b.rgb);
      return b.id === bodyId || Math.hypot(l[0] - bl[0], l[1] - bl[1], l[2] - bl[2]) < 15;
    }).length;
    // Doostřený neostrý snímek: pruh v barvě těla je skoro jistě zbytek rozmazání
    // (černá na modrém těle vyjde modrá), takže tam stačí jeden.
    if (like >= 2) return null;
    // Doostřený neostrý snímek na modrém těle: modrý pruh je skoro jistě zbytek
    // rozmazání (černá vyjde modrá). (Na béžovém těle to nejde: hnědá má odstín těla.)
    if (res.sigma) {
      const hue = l => Math.atan2(l[2], l[1]) * 180 / Math.PI, bh = hue(bl);
      if (Math.hypot(bl[1], bl[2]) > 20 && bh > -140 && bh < -60 && res.bands.some(b => {
        const l = rgbToLab(b.rgb);
        return Math.hypot(l[1], l[2]) > 15 && Math.abs(((hue(l) - bh + 540) % 360) - 180) < 45;
      })) return null;
    }
  }
  const bodyLen = res.bodyHi - res.bodyLo + 1;          // středy pruhů jsou od začátku těla
  const widths = res.bands.map(b => b.x1 - b.x0 + 1);
  const centers = res.bands.map(b => b.center);
  // Béžové tělo: stín na jeho konci se čte jako zlatý pruh. Prozradí ho zlatá na obou
  // koncích, nebo čtyři pruhy namačkané ke „zlatému“ konci a na druhém prázdno (skutečná
  // zlatá se tam ztratila). Radši nic než 300 Ω místo 10 kΩ.
  if (res.bodyRgb && res.bodyRgb[0] > res.bodyRgb[2]) {
    const G = i => ['gold', 'yellow'].includes(res.bands[i].id);
    if (n === 5 && G(0) && G(4)) return null;
    const m0 = centers[0], m1 = bodyLen - centers[n - 1];
    if (n === 4 && ((G(0) && m1 > 0.35 * bodyLen && m1 > 3 * m0) || (G(3) && m0 > 0.35 * bodyLen && m0 > 3 * m1))) return null;
  }
  let o = orient(res.bands.map(b => b.id), centers, bodyLen, widths);
  // Zlatý pruh tolerance se na fotkách často čte jako bílá nebo žlutá (odlesk,
  // vyvážení bílé; s hnědou to nejde, přibylo špatných čtení). U 4 pruhů bez
  // zlaté/stříbrné se zkusí zlatá na konci, jehož pruh má odstín zlaté; kterou
  // stranu, rozhodne skóre orientace (mezery, šířka pruhu).
  if (n === 4 && !['gold', 'silver'].includes(o.ids[3])) {
    let best = null;
    for (const end of [0, n - 1]) {
      const b = res.bands[end], [L, a, bb] = rgbToLab(b.rgb), h = Math.atan2(bb, a) * 180 / Math.PI;
      if (!['white', 'yellow'].includes(b.id) || h < 30 || h > 110 || L < 30) continue;
      const ids = res.bands.map((x, i) => (i === end ? 'gold' : x.id));
      const fwd = end === n - 1;
      const c = fwd ? centers : centers.map(x => bodyLen - x).reverse();
      const w = fwd ? widths : [...widths].reverse();
      const seq = fixRoles(fwd ? ids : [...ids].reverse());
      const s = orientationScore(seq, c, bodyLen, w);
      if (!best || s > best.s) best = { s, o: { ids: seq, reversed: !fwd } };
    }
    if (best) o = best.o;
  }
  // šedá tolerance (0,05 %) se skoro nevyrábí, je to vybledlá hnědá
  if (n === 5 && o.ids[4] === 'gray') o = { ...o, ids: [...o.ids.slice(0, 4), 'brown'] };
  const d = decode(o.ids);
  // běžné rezistory: 0,1 Ω až 100 MΩ; mimo to je skoro jistě chybné čtení
  if (!d || d.errors.length || d.ohms < 0.1 || d.ohms > 100e6) return null;
  // Běžné řady končí na 10 MΩ, ojediněle na 22 MΩ: 30 MΩ byla vždy přesvícená 10 MΩ
  if (d.ohms > 24e6) return null;
  // skutečné rezistory mají hodnotu z řady E24 / E96; jiná je skoro jistě chyba čtení
  if (!d.series) return null;
  // Doostření dělá mezi pruhy světlé zákmity, které se čtou jako stříbrná/zlatá
  // navíc: u doostřeného čtení ne 6 pruhů ani násobitel 0,1 / 0,01.
  if (res.sigma && (n === 6 || ['gold', 'silver'].includes(o.ids[layout(n).indexOf('m')]))) return null;
  // Béžové (uhlíkové) rezistory mají 4 pruhy: pátý je skoro jistě odlesk nebo stín
  // (v testech z fotek z internetu bylo všech 12 takových čtení špatně).
  if (n >= 5 && bodyKind(res.bodyRgb) === 'carbon film') return null;
  // 3 pruhy a 4 pruhy bez zlaté/stříbrné tolerance bývají neúplné čtení (chybí pruh)
  if (n === 3) return null;
  if (n === 4 && !['gold', 'silver'].includes(o.ids[3])) return null;
  // modré tělo, 4 pruhy a stříbrná na konci: skoro vždy 5 pruhů, z nichž se krajní nenašel
  if (n === 4 && o.ids[3] === 'silver' && bodyKind(res.bodyRgb) === 'metal film') return null;
  // poloha a šířka pruhů na těle (0–1) pro nakreslení rezistoru
  let geo = res.bands.map((b, i) => ({ x: b.center / bodyLen, w: widths[i] / bodyLen }));
  if (o.reversed) geo = geo.map(g => ({ x: 1 - g.x, w: g.w })).reverse();
  return { key: o.ids.join(','), ids: o.ids, d, geo, kind: bodyKind(res.bodyRgb) };
}

// Typ rezistoru podle barvy těla (jen vodítko, není to norma): béžové bývají uhlíkové,
// světle modré metalizované. U jiných barev se typ neurčuje.
export function bodyKind(rgb) {
  if (!rgb) return null;
  const [L, a, b] = rgbToLab(rgb), C = Math.hypot(a, b), h = Math.atan2(b, a) * 180 / Math.PI;
  if (L > 45 && C > 10 && C < 50 && h > 50 && h < 100) return 'carbon film';
  if (L > 35 && C > 15 && h > -135 && h < -65) return 'metal film';
  return null;
}
