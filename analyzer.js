// Rozpoznání barevných pruhů rezistoru z výřezu obrazu (ImageData).
// Postup: profil barev napříč tělem -> barva těla -> úseky lišící se od těla = pruhy
// -> klasifikace barvy -> určení orientace -> výpočet hodnoty.

export const COLORS = [
  { id: 'black',  name: 'černá',    css: '#111111', ref: [22, 22, 22],    digit: 0, mult: 1,    tc: 250 },
  { id: 'brown',  name: 'hnědá',    css: '#7a4520', ref: [100, 55, 30],   digit: 1, mult: 1e1,  tol: 1,    tc: 100 },
  { id: 'red',    name: 'červená',  css: '#d32020', ref: [190, 35, 35],   digit: 2, mult: 1e2,  tol: 2,    tc: 50 },
  { id: 'orange', name: 'oranžová', css: '#f07818', ref: [230, 115, 30],  digit: 3, mult: 1e3,  tc: 15 },
  { id: 'yellow', name: 'žlutá',    css: '#f2d22a', ref: [230, 205, 45],  digit: 4, mult: 1e4,  tc: 25 },
  { id: 'green',  name: 'zelená',   css: '#20a040', ref: [35, 140, 65],   digit: 5, mult: 1e5,  tol: 0.5,  tc: 20 },
  { id: 'blue',   name: 'modrá',    css: '#2050d0', ref: [35, 75, 180],   digit: 6, mult: 1e6,  tol: 0.25, tc: 10 },
  { id: 'violet', name: 'fialová',  css: '#8a3cc0', ref: [120, 55, 155],  digit: 7, mult: 1e7,  tol: 0.1,  tc: 5 },
  { id: 'gray',   name: 'šedá',     css: '#8a8a8a', ref: [128, 128, 128], digit: 8, mult: 1e8,  tol: 0.05, tc: 1 },
  { id: 'white',  name: 'bílá',     css: '#f4f4f4', ref: [238, 238, 238], digit: 9, mult: 1e9 },
  { id: 'gold',   name: 'zlatá',    css: '#c9a040', ref: [180, 145, 70],  mult: 0.1,  tol: 5 },
  { id: 'silver', name: 'stříbrná', css: '#c4c4cc', ref: [178, 178, 184], mult: 0.01, tol: 10 },
];
export const COLOR = Object.fromEntries(COLORS.map(c => [c.id, c]));

const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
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
  // vyvážení bílé jen když je tělo opravdu podobné referenci
  const wb = best < 0.06;
  return [0, 1, 2].map(k => L * (wb ? clamp(ref[k] / Math.max(1, body[k]) / L, 0.8, 1.25) : 1));
}

// ---------- hlavní analýza ----------
// Rezistor nemusí ležet přesně uprostřed rámečku: zkusí se tři vodorovné pásy
// a vezme se ten, kde je tělo rezistoru nejlépe vidět.
const STRIPS = [0.5, 0.35, 0.65, 0.2, 0.8].map(c => [c - 0.12, c + 0.12]);

export function analyze(img) {
  let best = null;
  for (const [a, b] of STRIPS) {
    const r = analyzeStrip(img, a, b);
    if (!best || r.score > best.score) best = r;
  }
  return best;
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

function analyzeStrip(img, stripFrom, stripTo) {
  const prof = extractProfile(img, stripFrom, stripTo);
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
  unmixBands(bands, bodyRgb);
  refineBands(bands);

  const plausible = bands.length >= 3 && bands.length <= 6;
  return {
    width: len, profile: prof, bodyRgb, bodyLo: lo, bodyHi: hi, bodyShare: body.coverage,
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
export function _refine(bands, body) { if (body) unmixBands(bands, body); return refineBands(bands); }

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
function refineBands(bands) {
  const info = bands.map(b => {
    const [L, a, bb] = rgbToLab(b.rgb);
    return { L, C: Math.hypot(a, bb), h: Math.atan2(bb, a) * 180 / Math.PI };
  });
  // černá: velmi tmavá, nebo tmavá a skoro bez barvy
  const isBlack = info.map(({ L, C }) => L < 15 || (L < 32 && C < 14));
  bands.forEach((b, i) => { if (isBlack[i]) b.id = 'black'; });
  // teplé tmavší pruhy (kandidáti na hnědou / červenou), i když vyšly jako černá
  const warm = bands.map((_, i) => i).filter(i => {
    const { L, C, h } = info[i];
    return !isBlack[i] && C >= 14 && L < 50 && h > -30 && h < 55 &&
      ['red', 'brown', 'violet', 'orange', 'black'].includes(bands[i].id);
  });
  if (!warm.length) return;
  const redness = i => info[i].C - 0.8 * info[i].h + info[i].L;
  const sorted = warm.map(i => [redness(i), i]).sort((p, q) => p[0] - q[0]);
  let gap = 0, at = -1;
  for (let k = 0; k + 1 < sorted.length; k++) {
    const d = sorted[k + 1][0] - sorted[k][0];
    if (d > gap) { gap = d; at = k; }
  }
  if (gap > 15) sorted.forEach(([, i], k) => (bands[i].id = k <= at ? 'brown' : 'red'));
  else sorted.forEach(([v, i]) => (bands[i].id = v > 60 ? 'red' : 'brown'));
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
      if (c.digit === undefined) errors.push(`${i + 1}. pruh nemůže být ${c.name}`);
      mant = mant * 10 + (c.digit ?? 0); digits++;
    } else if (role === 'm') mult = c.mult;
    else if (role === 't') {
      if (c.tol === undefined) errors.push(`${c.name} není barva tolerance`);
      else tol = c.tol;
    } else if (role === 'c') tc = c.tc ?? null;
  });
  const ohms = Number((mant * mult).toPrecision(6));
  const series = digits === 2 ? (E24.includes(mant) ? 'E24' : null)
    : (E96.includes(mant) ? 'E96' : (mant % 10 === 0 && E24.includes(mant / 10) ? 'E24' : null));
  return { ohms, tol, tc, mant, series, errors };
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
    else s += ({ brown: 1, red: 0.5, gold: 0.5, gray: -1 })[t] || 0;
  }
  // Geometrie konců (změřeno na skutečných rezistorech): pruh tolerance bývá širší (89 %),
  // dál od konce těla (82 %) a oddělený větší mezerou (79 %). Každé vodítko hlasuje.
  if (tIdx > 0 && centers && centers.length === n) {
    const vote = (tolSide, firstSide) => {
      if (!(tolSide > 0 && firstSide > 0)) return 0;
      const r = tolSide / firstSide;
      return r > 1.05 ? 1 : r < 1 / 1.05 ? -1 : 0;
    };
    const last = n - 1;
    s += 1.5 * vote(centers[tIdx] - centers[tIdx - 1], centers[1] - centers[0]);
    if (width) s += 1.5 * vote(width - centers[last], centers[0]);
    if (widths && widths.length === n) s += 1.5 * vote(widths[last], widths[0]);
  }
  const d = decode(ids);
  if (d && d.series) s += 2;
  return s;
}

// vrací pořadí čtení (zleva doprava nebo obráceně)
// stříbrná nemůže být číslice: na místě číslice je to šedá (vypadají skoro stejně)
function fixRoles(ids) {
  const roles = layout(ids.length);
  return ids.map((id, i) => (roles[i] === 'd' && id === 'silver' ? 'gray' : id));
}

export function orient(ids, centers, width, widths) {
  const fwd = fixRoles(ids);
  const rev = fixRoles([...ids].reverse());
  const revC = centers ? centers.map(c => width - c).reverse() : null;
  const revW = widths ? [...widths].reverse() : null;
  const a = orientationScore(fwd, centers, width, widths);
  const b = orientationScore(rev, revC, width, revW);
  return b > a ? { ids: rev, reversed: true } : { ids: fwd, reversed: false };
}

export function formatOhms(v) {
  const units = [[1e9, 'GΩ'], [1e6, 'MΩ'], [1e3, 'kΩ'], [1, 'Ω']];
  for (const [f, u] of units) {
    if (v >= f || f === 1) {
      const num = (v / f).toLocaleString('cs-CZ', { maximumFractionDigits: 3 });
      return `${num} ${u}`;
    }
  }
}
export function formatTol(t) {
  return `±${t.toLocaleString('cs-CZ')} %`;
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
