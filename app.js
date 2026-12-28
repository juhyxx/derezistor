import { locateAt, readBody, LOC_ANGLES, formatOhms, formatTol, seriesOf, layout, COLOR, edgeWidth } from './analyzer.js';

const $ = id => document.getElementById(id);
let video = $('video');
const guide = $('guide');
const valueEl = $('value'), tolEl = $('tol'), colorsEl = $('colors'), hintEl = $('hint');

const work = document.createElement('canvas');
const wctx = work.getContext('2d', { willReadFrequently: true });

let track = null;
let caps = {};
let looping = false;
// zoom vůči hlavnímu objektivu; 3× = rezistor je velký i z dálky, kde iPhone zaostří.
// Tlačítkem se přepíná na menší (zkouška čtení s menším zoomem), volba se pamatuje.
const ZOOMS = [3, 2, 1.5, 1];
let zoom = ZOOMS.includes(Number(localStorage.getItem('zoom'))) ? Number(localStorage.getItem('zoom')) : 3;
let digital = 1;           // část zoomu dělaná výřezem (když kamera neumí zoom sama)
let cameras = [];          // zadní kamery k přepínání
let cameraId = localStorage.getItem('camera') || null;
let history = [];          // posledních pár výsledků kvůli stabilitě
let shownKey = null;

// ---------- kamera ----------
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return fail('This browser cannot use the camera. Open the app over HTTPS in Chrome or Safari.');
  }
  try {
    await openStream(cameraId);
  } catch (e) {
    if (cameraId) {                      // uložená kamera už neexistuje
      cameraId = null; localStorage.removeItem('camera');
      try { await openStream(null); } catch (e2) { return failCam(e2); }
    } else return failCam(e);
  }
  await listCameras();
  if (!cameraId && isIOS) await preferMacroCamera();
  showCamLabel();
  ensureAudio();
  if (!looping) { looping = true; requestAnimationFrame(loop); }
}

// na iPhonu přepnout na „Trojitý“ (nebo „Duální širokoúhlý“) fotoaparát, který zblízka
// sám přejde na makro; jen když umí zoom, jinak by obraz byl ultraširokoúhlý
async function preferMacroCamera() {
  const virt = cameras.filter(c => VIRTUAL_WIDE.test(c.label));
  const pref = virt.find(c => /triple|trojit/i.test(c.label)) || virt[0];
  const cur = track?.getSettings?.().deviceId;
  if (!pref || pref.deviceId === cur) return;
  try {
    await openStream(pref.deviceId);
    if (!caps.zoom) await openStream(cur);
  } catch {
    try { await openStream(cur); } catch {}
  }
}

function showCamLabel() {
  const el = $('camLabel');
  el.textContent = track?.label || '';
  el.hidden = cameras.length < 2 || !track?.label;
}

function failCam(e) {
  fail('Could not start the camera.<br><br>Allow camera access in the browser settings and reload the page.<br><small>' + e.name + '</small>');
}

async function openStream(id) {
  track?.stop();
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: id ? { deviceId: { exact: id }, ...size } : { facingMode: { ideal: 'environment' }, ...size },
  });
  await showStream(stream);
  track = stream.getVideoTracks()[0];
  caps = track.getCapabilities?.() || {};
  $('torch').hidden = !caps.torch;
  torchOn = false; $('torch').classList.remove('on');
  await applyZoom();
  setupFocusSlider();
  focus();
  // svítilna se zapne sama (pruhy jsou pak mnohem lépe vidět), pokud ji uživatel nevypnul
  if (caps.torch && localStorage.getItem('torch') !== 'off') setTorch(true);
}

// Safari 27 (iOS 27) vykreslí druhý stream ve stejném <video> zmenšený na 56 % (WebKit 330932)
// a obraz pak nesedí s rámečkem. Každý další stream proto dostane nový prvek <video>.
async function showStream(stream) {
  const old = video;
  if (old.srcObject) {
    const v = old.cloneNode();
    v.muted = true;
    old.after(v);
    video = v;
  }
  video.srcObject = stream;
  try { await video.play(); }
  finally {
    if (video !== old) { old.srcObject = null; old.remove(); }
  }
}

// ruční ostření (jen kde to prohlížeč umí, typicky Chrome na Androidu)
function setupFocusSlider() {
  const fd = caps.focusDistance;
  const ok = fd && fd.max > fd.min && (caps.focusMode || []).includes('manual');
  $('focusRow').hidden = !ok;
  if (!ok) return;
  const sl = $('focus');
  sl.min = fd.min; sl.max = fd.max; sl.step = fd.step || (fd.max - fd.min) / 100;
  sl.value = track.getSettings?.().focusDistance ?? fd.min;
  $('focusAuto').classList.add('on');
}

// zadní kamery (názvy jsou známé až po povolení přístupu)
async function listCameras() {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  const back = all.filter(d => !/front|přední|user|facetime|selfie/i.test(d.label));
  cameras = back.length ? back : all;
  $('cam').hidden = cameras.length < 2;
}

// ---------- zoom a ostření ----------
// iPhone: virtuální kamery „Trojitý“ / „Duální širokoúhlý“ se zblízka samy přepnou na makro.
// Jejich zoom 1 je ultraširokoúhlý objektiv, hlavní objektiv odpovídá zoomu 2.
const VIRTUAL_WIDE = /triple|trojit|dual.?wide|(duáln|dvojit)\S*\s+\S*širok/i;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const lensFactor = () => (VIRTUAL_WIDE.test(track?.label || '') ? 2 : 1);

async function applyZoom() {
  const want = zoom * lensFactor();
  let hw = 1;
  if (caps.zoom) {
    hw = Math.min(Math.max(want, caps.zoom.min || 1), caps.zoom.max);
    try { await track.applyConstraints({ advanced: [{ zoom: hw }] }); } catch { hw = 1; }
  }
  digital = Math.max(1, want / hw);
  const t = digital > 1 ? `scale(${digital})` : '';
  video.style.transform = t;
  $('zoom').textContent = zoom.toLocaleString('en-US') + '×';
  // čím menší zoom, tím blíž k rezistoru (3× ≈ 25 cm)
  hintEl.firstChild.textContent = 'Aim at a resistor so it lies in the frame. Hold the phone about ' +
    Math.max(10, Math.round(25 * zoom / 3 / 5) * 5) + ' cm away.';
}

// doostřit na střed (rámeček); kde to jde, jinak nechat průběžné ostření
async function focus() {
  if (!track) return;
  const modes = caps.focusMode || [];
  const poi = caps.pointsOfInterest !== undefined ? { pointsOfInterest: [{ x: 0.5, y: 0.5 }] } : {};
  try {
    if (modes.includes('single-shot')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot', ...poi }] });
      setTimeout(() => modes.includes('continuous') &&
        track.applyConstraints({ advanced: [{ focusMode: 'continuous', ...poi }] }).catch(() => {}), 1500);
    } else if (modes.includes('continuous')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous', ...poi }] });
    }
  } catch {}
}

function fail(msg) {
  const el = $('error');
  el.innerHTML = msg;
  el.hidden = false;
}

// ---------- živé čtení ----------
// bod na obrazovce -> souřadnice ve snímku kamery (object-fit: cover + digitální zoom)
function viewToSource(px, py) {
  const vw = video.videoWidth, vh = video.videoHeight;
  const W = window.innerWidth, H = window.innerHeight;
  const s = Math.max(W / vw, H / vh);
  const ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
  const x = W / 2 + (px - W / 2) / digital, y = H / 2 + (py - H / 2) / digital;
  return { x: (x - ox) / s, y: (y - oy) / s, k: s * digital };   // k = px obrazovky na px snímku
}

// otočený výřez snímku se středem (cx, cy), délkou len a náklonem ang
function cropRotated(src, cx, cy, len, ang, outW, outH) {
  work.width = outW; work.height = outH;
  wctx.setTransform(1, 0, 0, 1, 0, 0);
  wctx.fillStyle = '#000'; wctx.fillRect(0, 0, outW, outH);
  wctx.translate(outW / 2, outH / 2);
  wctx.scale(outW / len, outW / len);
  wctx.rotate(-ang);
  wctx.translate(-cx, -cy);
  wctx.drawImage(src, 0, 0);
  wctx.setTransform(1, 0, 0, 1, 0, 0);
  return wctx.getImageData(0, 0, outW, outH);
}

// Oblast čtení je čtvercový rámeček a rezistor v něm může ležet v libovolném směru.
// V každém snímku se zkusí natočení, které naposledy vyšlo nejlépe (doladěné podle
// okrajů těla), a tři další z 12 (po 15°) na střídačku; celý kruh za 4 snímky.
// Nalezené tělo se pak vyřízne znovu, natěsno a v plném rozlišení kamery, a čte se.
const sampleVideo = (cx, cy, len, ang, w, h) => cropRotated(video, cx, cy, len, ang, w, h);
let bestAng = 0, explore = 0;
let deblurMs = 0, deblurSkip = 0;

function readGuide() {
  if (!video.videoWidth) return null;
  const r = guide.getBoundingClientRect();
  if (r.width < 20) return null;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const c = viewToSource(cx, cy);
  const area = { cx: c.x, cy: c.y, size: (Math.min(r.width, r.height) - 6) / c.k };
  let best = null;
  for (const a of [bestAng, ...[0, 1, 2].map(() => LOC_ANGLES[explore++ % LOC_ANGLES.length])]) {
    const l = locateAt(sampleVideo, area, a);
    if (!best || l.score > best.score) best = l;
  }
  bestAng = best.ang;
  const out = { img: best.img, res: best.res, result: null, score: best.score, ang: best.ang, srcLen: area.size };
  if (!best.body) return out;
  // neostrý snímek se zkusí doostřit; je to pomalejší, takže když to trvá dlouho,
  // jen v každém druhém snímku
  const t0 = performance.now();
  const deblur = deblurMs < 60 || ++deblurSkip % 2 === 0;
  const fine = readBody(sampleVideo, best.body, best.ang, deblur);
  if (deblur && !fine.result) deblurMs = deblurMs * 0.7 + (performance.now() - t0) * 0.3;
  return { ...out, img: fine.img, res: fine.res, base: fine.base, result: fine.result, fine: true };
}

// ---------- ladicí režim (?debug=1) ----------
// Každou sekundu pošle na server (POST /log), co aplikace vidí; každé třetí odeslání
// i výřez rámečku. Slouží jen pro test s lokálním vývojovým serverem.
const DEBUG = new URLSearchParams(location.search).has('debug');
let dbgLast = 0, dbgN = 0;
const dbgCanvas = DEBUG ? document.createElement('canvas') : null;
function debugSend(r) {
  if (!DEBUG || performance.now() - dbgLast < 1000) return;
  dbgLast = performance.now();
  const res = r.res, rnd = a => a && a.map(Math.round);
  const p = {
    t: new Date().toISOString().slice(11, 19), cam: track?.label, zoom, digital, torch: torchOn,
    video: `${video.videoWidth}x${video.videoHeight}`, srcLen: Math.round(r.srcLen),
    ang: Math.round(r.ang * 180 / Math.PI), score: +r.score.toFixed(2), fine: !!r.fine,
    sigma: res.sigma, deblurMs: Math.round(deblurMs), audio: audio ? audio.state : 'none', session: navigator.audioSession?.type,
    body: rnd(res.bodyRgb), span: [res.bodyLo, res.bodyHi], strip: res.strip,
    thr: res.threshold && +res.threshold.toFixed(1),
    bands: res.bands.map(b => ({ x: [b.x0, b.x1], rgb: rnd(b.raw || b.rgb), fix: b.raw && rnd(b.rgb), id: b.id, alts: b.alts })),
    reading: r.result ? r.result.ids.join('-') : null,
    value: r.result ? formatOhms(r.result.d.ohms) : null,
    shown: valueEl.textContent + ' ' + tolEl.textContent, stable: guide.classList.contains('ok'),
  };
  if (dbgN % 5 === 0) p.diag = {
    ua: navigator.userAgent,
    caps: Object.keys(caps).join(','), focus: caps.focusMode, settings: track?.getSettings?.(),
    inverted: matchMedia('(inverted-colors: inverted)').matches,
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
    contrast: matchMedia('(prefers-contrast: more)').matches,
    chips: [...colorsEl.querySelectorAll('.chip')].map(c => c.querySelector('.nm').textContent + '=' +
      getComputedStyle(c.querySelector('.sw')).backgroundColor),
    filter: getComputedStyle(document.documentElement).filter + ' ' + getComputedStyle(document.body).filter,
    htmlAttrs: [...document.documentElement.attributes].map(a => a.name + '=' + a.value.slice(0, 40)),
    styles: [...document.querySelectorAll('style,link[rel=stylesheet]')].map(e => e.id || e.className || e.href || 'style').slice(0, 10),
  };
  if (dbgN++ % 1 === 0) {
    dbgCanvas.width = r.img.width; dbgCanvas.height = r.img.height;
    dbgCanvas.getContext('2d').putImageData(r.img, 0, 0);
    p.img = dbgCanvas.toDataURL('image/png');
  }
  fetch('log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }).catch(() => {});
}
if (DEBUG) {
  const tag = document.createElement('div');
  tag.textContent = 'DEBUG';
  tag.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top));left:8px;background:#d00;color:#fff;font:700 11px system-ui;padding:3px 6px;border-radius:6px;z-index:9';
  document.body.appendChild(tag);
}

// ---------- smyčka ----------
let lastRun = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (t - lastRun < 150) return;
  lastRun = t;
  const r = readGuide();
  if (!r) return;
  history.push(r.result);
  if (history.length > 7) history.shift();
  render();
  updateSharp(r, t);
  if (DEBUG) window.__last = r;
  debugSend(r);
}

// Ukazatel ostrosti: proužek v rámečku, červený (rozmazané) → zelený (ostré).
// Měří se šířka přechodů na okrajích pruhů ve výřezu těla; mění se plynule.
let sharpVal = 0, sharpT = -1e9;
const sharpEl = $('sharp'), sharpBar = sharpEl.firstElementChild;
function updateSharp(r, t) {
  const res = r.base || r.res, body = res.bodyHi - res.bodyLo + 1;
  // tělo, které nevyplňuje celý výřez (jinak je to spíš pozadí než rezistor)
  const hasBody = body > 0 && body < r.img.width * 0.9;
  let target = null;
  if (hasBody) {
    const w = edgeWidth(res);
    // přepočet na výřez, kde tělo měří ~185 px (2. fáze), kde se prahy měřily:
    // 4 px a méně = ostré, 9 px a víc = rozmazané. Tělo bez rozeznatelných pruhů = rozmazané.
    target = w == null ? 0 : Math.min(1, Math.max(0, (9 - w * 185 / body) / 5));
  }
  if (target != null) {
    sharpVal += (target - sharpVal) * 0.35;
    sharpT = t;
  }
  const live = t - sharpT < 1200;           // bez měření (rezistor mimo rámeček) zešedne
  sharpEl.classList.toggle('idle', !live);
  sharpBar.style.width = `${Math.round(8 + 92 * sharpVal)}%`;
  sharpBar.style.background = `hsl(${Math.round(120 * sharpVal)}, 85%, 50%)`;
}

// Výsledek, který se v posledních snímcích opakuje (aspoň 3 ze 7), se zobrazí
// a zůstane na obrazovce, dokud se stejně spolehlivě nepřečte jiný.
function render() {
  const counts = new Map();
  for (const r of history) if (r) counts.set(r.key, (counts.get(r.key) || 0) + 1);
  let best = null, bestN = 0;
  for (const [k, c] of counts) if (c > bestN) { bestN = c; best = k; }
  const stable = bestN >= 3;
  guide.classList.toggle('ok', stable);
  // Pípnutí při každém novém přečtení: při jiné hodnotě, ale i při stejné, pokud se
  // zobrazená hodnota aspoň 0,6 s nečetla (rezistor zmizel z rámečku, přišel další).
  // Podle času, ne podle řady prázdných snímků: při výměně rezistoru se mezi tím
  // občas něco přečte a řada by se přerušila.
  const now = performance.now(), last = history[history.length - 1];
  if (last && last.key === shownKey) lastSeen = now;
  else if (now - lastSeen > 600) armed = true;
  if (stable) {
    const prev = shownKey;
    show(history.findLast(h => h && h.key === best));
    // znovu pípne jen při skutečném čtení v tomto snímku (ne ze starých v historii)
    if (shownKey !== prev || (armed && last?.key === best)) {
      feedback(); lastSeen = now; armed = false;
    }
  }
}
let lastSeen = 0, armed = true;

function show(r) {
  if (!r) {
    shownKey = null;
    valueEl.textContent = '…';
    tolEl.textContent = '';
    colorsEl.innerHTML = '';
    hintEl.classList.remove('off');
    return;
  }
  if (r.key === shownKey) return;
  shownKey = r.key;
  hintEl.classList.add('off');
  valueEl.textContent = formatOhms(r.d.ohms);
  tolEl.textContent = [formatTol(r.d.tol), seriesOf(r.d.ohms), r.d.tc && `${r.d.tc} ppm/K`, r.kind].filter(Boolean).join(' · ');
  const roles = layout(r.ids.length);
  colorsEl.innerHTML = '<div class="labels">' + r.ids.map((id, i) => {
    const c = COLOR[id];
    return `<div class="chip"><div class="sw" style="background:${c.css}"></div>` +
      `<div class="nm">${c.name}</div><div class="mn">${meaning(c, roles[i])}</div></div>`;
  }).join('') + '</div>';
  colorsEl.prepend(drawResistor(r));
}

// Rezistor nakreslený s přečtenými pruhy tam, kde je aplikace na těle našla.
// Kreslí se do canvasu: tmavé režimy prohlížeče přebarvují barvy v SVG a textu
// (černá pak vyjde bílá), ale do pixelů canvasu nezasahují.
function drawResistor(r) {
  const W = 300, H = 60, dpr = Math.min(3, window.devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.className = 'res';
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const bx = 40, bw = 220, by = 8, bh = 44;
  const rr = (x, y, w, h, rad) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h); };
  const vgrad = (y0, y1, stops) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    return gr;
  };

  // vývody: lesklý kovový drát
  g.fillStyle = vgrad(26, 34, [[0, '#8c9096'], [0.35, '#f4f6f8'], [0.6, '#c3c7cc'], [1, '#6c7076']]);
  rr(2, 26, W - 4, 8, 4); g.fill();

  // stín pod tělem
  g.fillStyle = 'rgba(0,0,0,.35)';
  rr(bx + 3, by + 4, bw, bh, 7); g.fill();

  const body = () => rr(bx, by, bw, bh, 7);
  g.fillStyle = '#2f74d0'; body(); g.fill();
  g.save(); body(); g.clip();
  r.ids.forEach((id, i) => {
    const p = r.geo?.[i] || { x: (i + 0.7) / (r.ids.length + 0.6), w: 0.07 };
    const w = Math.max(9, Math.min(24, p.w * bw));
    const x = bx + Math.max(0.08, Math.min(0.92, p.x)) * bw - w / 2;
    g.fillStyle = COLOR[id].css;
    g.fillRect(x, by, w, bh);
  });
  // válcové stínování přes tělo i pruhy: světlo shora, tma dole
  g.fillStyle = vgrad(by, by + bh, [
    [0, 'rgba(255,255,255,.30)'], [0.18, 'rgba(255,255,255,.12)'], [0.45, 'rgba(255,255,255,0)'],
    [0.7, 'rgba(0,0,0,.12)'], [1, 'rgba(0,0,0,.55)'],
  ]);
  g.fillRect(bx, by, bw, bh);
  // lesklý odlesk podél těla
  g.fillStyle = vgrad(by + bh * 0.16, by + bh * 0.34, [
    [0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)'],
  ]);
  g.fillRect(bx + 10, by + bh * 0.16, bw - 20, bh * 0.18);
  // zaoblené konce: ztmavení k okrajům
  for (const [x0, x1] of [[bx, bx + 14], [bx + bw, bx + bw - 14]]) {
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(Math.min(x0, x1), by, 14, bh);
  }
  g.restore();
  g.strokeStyle = 'rgba(5,25,60,.9)'; g.lineWidth = 1.5; body(); g.stroke();
  return cv;
}

// co daný pruh znamená podle své pozice
function meaning(c, role) {
  if (role === 'd') return String(c.digit);
  if (role === 'm') return '×' + formatOhms(c.mult).replace(' ', '\u00a0');
  if (role === 't') return formatTol(c.tol);
  if (role === 'c') return `${c.tc} ppm/K`;
  return '';
}

// ---------- pípnutí (a na Androidu zavibrování) při přečtení nové hodnoty ----------
// Safari dovolí zvuk bez klepnutí, když stránka zrovna používá kameru: zvuk se proto
// připraví hned po spuštění kamery. Klepnutí kamkoli ho pro jistotu odemkne taky.
// iPhone vibrovat z webu neumí.
let audio = null;
function ensureAudio() {
  // iPhone v tichém režimu ztlumí zvuk webu; „playback“ hraje i tak (Safari 17+)
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch {}
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (audio.state !== 'running') audio.resume().catch(() => {});
  return audio;
}
function unlockAudio(e) {
  if (!e.isTrusted || !ensureAudio()) return;
  // tichý zvuk přímo v klepnutí
  const b = audio.createBuffer(1, 1, 22050), src = audio.createBufferSource();
  src.buffer = b; src.connect(audio.destination); src.start(0);
}
document.addEventListener('touchend', unlockAudio, { capture: true });
document.addEventListener('click', unlockAudio, { capture: true });

function beep() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const play = () => {
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1760, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.13);
  };
  if (ctx.state === 'running') play();
  else ctx.resume().then(play, () => {});
}

function feedback() {
  navigator.vibrate?.(60);
  beep();
}

// ---------- ovládání ----------
$('focus').addEventListener('input', e => {
  $('focusAuto').classList.remove('on');
  track?.applyConstraints({ advanced: [{ focusMode: 'manual', focusDistance: Number(e.target.value) }] }).catch(() => {});
});
$('focusAuto').addEventListener('click', () => {
  $('focusAuto').classList.add('on');
  focus();
});

$('zoom').addEventListener('click', () => {
  zoom = ZOOMS[(ZOOMS.indexOf(zoom) + 1) % ZOOMS.length];
  localStorage.setItem('zoom', zoom);
  history = [];
  applyZoom();
});

// přepnutí na další zadní kameru (makro / širokoúhlá / tele)
$('cam').addEventListener('click', async () => {
  if (cameras.length < 2) return;
  const cur = track?.getSettings?.().deviceId;
  const i = cameras.findIndex(c => c.deviceId === cur);
  const next = cameras[(i + 1) % cameras.length];
  try {
    await openStream(next.deviceId);
    cameraId = next.deviceId;
    localStorage.setItem('camera', cameraId);
    history = [];
    showCamLabel();
  } catch { toast('This camera cannot be used'); }
});

let toastT;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2000);
}

let torchOn = false;
async function setTorch(on) {
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] });
    torchOn = on;
  } catch { torchOn = false; }
  $('torch').classList.toggle('on', torchOn);
}
$('torch').addEventListener('click', async () => {
  await setTorch(!torchOn);
  localStorage.setItem('torch', torchOn ? 'on' : 'off');
});
// po návratu do aplikace iOS svítilnu zhasne: znovu ji rozsvítit
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && caps.torch && localStorage.getItem('torch') !== 'off') setTorch(true);
});

// Offline režim; v ladicím režimu (lokální server se self-signed certifikátem) ne,
// tam by uložený service worker mohl zablokovat načtení stránky.
// ---------- zatřesení telefonem smaže naměřenou hodnotu ----------
// iOS pustí stránku k pohybovému senzoru jen po svolení, o které se smí zeptat až
// po klepnutí: první klepnutí kamkoli vyvolá dotaz. Jinde (Android) jde hned.
let shakes = [], lastClear = 0;
function onMotion(e) {
  const a = e.acceleration?.x != null ? e.acceleration : null;
  let m;
  if (a) m = Math.hypot(a.x, a.y, a.z);
  else {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    m = Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
  }
  const now = performance.now();
  if (m > 14) {
    shakes = shakes.filter(t => now - t < 800);
    if (!shakes.length || now - shakes[shakes.length - 1] > 120) shakes.push(now);
    if (shakes.length >= 3 && now - lastClear > 1500) {
      lastClear = now; shakes = [];
      history = [];
      guide.classList.remove('ok');
      show(null);
      armed = true;
      toast('Cleared');
    }
  }
}
function enableShake() {
  const DME = window.DeviceMotionEvent;
  if (!DME) return;
  if (typeof DME.requestPermission === 'function') {
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.textContent = 'Tap to enable shake-to-clear.';
    hintEl.append(tip);
    let asked = false;
    const ask = e => {
      if (asked || !e.isTrusted) return;
      asked = true;
      DME.requestPermission()
        .then(st => { if (st === 'granted') addEventListener('devicemotion', onMotion); tip.remove(); })
        .catch(() => { asked = false; });
    };
    document.addEventListener('touchend', ask, { capture: true });
    document.addEventListener('click', ask, { capture: true });
  } else addEventListener('devicemotion', onMotion);
}
enableShake();

if ('serviceWorker' in navigator) {
  if (DEBUG) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
  else navigator.serviceWorker.register('sw.js').catch(() => {});
}
startCamera();
