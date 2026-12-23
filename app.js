import { analyze, orient, decode, formatOhms, formatTol, layout, COLOR } from './analyzer.js';

const $ = id => document.getElementById(id);
const video = $('video'), still = $('still'), guide = $('guide');
const valueEl = $('value'), tolEl = $('tol'), colorsEl = $('colors'), hintEl = $('hint');

const work = document.createElement('canvas');
const wctx = work.getContext('2d', { willReadFrequently: true });

let track = null;
let caps = {};
let paused = false;
let looping = false;
let zoom = Number(localStorage.getItem('zoom')) || 2;   // požadovaný zoom
let digital = 1;           // část zoomu dělaná výřezem (když kamera neumí zoom sama)
let cameras = [];          // zadní kamery k přepínání
let cameraId = localStorage.getItem('camera') || null;
let history = [];          // posledních pár výsledků kvůli stabilitě
let shownKey = null;

// ---------- kamera ----------
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return fail('Tento prohlížeč neumí použít fotoaparát. Otevři aplikaci přes HTTPS v Chrome nebo Safari.');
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
  fail('Nepodařilo se spustit fotoaparát.<br><br>Povol přístup ke kameře v nastavení prohlížeče a stránku obnov.<br><small>' + e.name + '</small>');
}

async function openStream(id) {
  track?.stop();
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: id ? { deviceId: { exact: id }, ...size } : { facingMode: { ideal: 'environment' }, ...size },
  });
  video.srcObject = stream;
  await video.play();
  track = stream.getVideoTracks()[0];
  caps = track.getCapabilities?.() || {};
  $('torch').hidden = !caps.torch;
  torchOn = false; $('torch').classList.remove('on');
  await applyZoom();
  setupFocusSlider();
  focus();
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
  video.style.transform = still.style.transform = t;
  document.querySelectorAll('#zoom button').forEach(b => b.classList.toggle('on', Number(b.dataset.z) === zoom));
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

// ---------- výřez rámečku z obrazu kamery ----------
function grabGuide() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return null;
  const W = window.innerWidth, H = window.innerHeight;
  const s = Math.max(W / vw, H / vh);           // object-fit: cover
  const ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
  const r = guide.getBoundingClientRect();
  // digitální zoom = CSS scale kolem středu obrazovky -> přepočet rámečku zpět
  const g = {
    left: W / 2 + (r.left - W / 2) / digital, top: H / 2 + (r.top - H / 2) / digital,
    width: r.width / digital, height: r.height / digital,
  };
  const inset = 3 / digital;                      // nebrat rámeček samotný
  const sx = (g.left + inset - ox) / s, sy = (g.top + inset - oy) / s;
  const sw = (g.width - 2 * inset) / s, sh = (g.height - 2 * inset) / s;
  const outW = Math.min(360, Math.round(sw));
  if (!(outW >= 16)) return null;                 // video ještě/už nemá obraz
  const outH = Math.max(8, Math.round(outW * sh / sw));
  work.width = outW; work.height = outH;
  wctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  return wctx.getImageData(0, 0, outW, outH);
}

// ---------- smyčka ----------
let lastRun = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (paused || t - lastRun < 150) return;
  lastRun = t;
  const img = grabGuide();
  if (!img) return;

  const res = analyze(img);
  let result = null;
  const n = res.bands.length;
  if (res.ok && n >= 3 && n <= 6) {
    const o = orient(res.bands.map(b => b.id), res.bands.map(b => b.center), res.width);
    const d = decode(o.ids);
    // běžné rezistory: 0,1 Ω až 100 MΩ; mimo to je skoro jistě chybné čtení
    if (d && !d.errors.length && d.ohms >= 0.1 && d.ohms <= 100e6) result = { key: o.ids.join(','), ids: o.ids, d };
  }

  history.push(result);
  if (history.length > 7) history.shift();
  render();
}

// zobrazí výsledek, který se v posledních snímcích opakuje nejčastěji
function render() {
  const counts = new Map();
  for (const r of history) if (r) counts.set(r.key, (counts.get(r.key) || 0) + 1);
  let best = null, bestN = 0;
  for (const [k, c] of counts) if (c > bestN) { bestN = c; best = k; }

  const stable = bestN >= 3;
  guide.classList.toggle('ok', stable);

  if (!best) {
    if (history.every(r => !r) && history.length >= 7) show(null);
    return;
  }
  if (stable) {
    const r = history.findLast(h => h && h.key === best);
    show(r);
  }
  valueEl.classList.toggle('weak', !stable);
}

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
  tolEl.textContent = formatTol(r.d.tol) + (r.d.tc ? ` · ${r.d.tc} ppm/K` : '');
  const roles = layout(r.ids.length);
  colorsEl.innerHTML = r.ids.map((id, i) => {
    const c = COLOR[id];
    return `<div class="chip"><div class="sw" style="background:${c.css}"></div>` +
      `<div class="nm">${c.name}</div><div class="mn">${meaning(c, roles[i])}</div></div>`;
  }).join('');
}

// co daný pruh znamená podle své pozice
function meaning(c, role) {
  if (role === 'd') return String(c.digit);
  if (role === 'm') return '×' + formatOhms(c.mult).replace(' ', '\u00a0');
  if (role === 't') return formatTol(c.tol);
  if (role === 'c') return `${c.tc} ppm/K`;
  return '';
}

// ---------- ovládání ----------
// klepnutí kamkoli: zastavit / pokračovat (aby šla hodnota v klidu přečíst)
document.addEventListener('click', e => {
  if (e.target.closest('#controls, #focusRow') || !track) return;
  paused = !paused;
  $('paused').hidden = !paused;
  if (paused) {
    still.width = video.videoWidth; still.height = video.videoHeight;
    still.getContext('2d').drawImage(video, 0, 0);
    still.hidden = false;
    navigator.vibrate?.(30);
  } else {
    still.hidden = true;
    history = [];
    focus();
  }
});

$('focus').addEventListener('input', e => {
  $('focusAuto').classList.remove('on');
  track?.applyConstraints({ advanced: [{ focusMode: 'manual', focusDistance: Number(e.target.value) }] }).catch(() => {});
});
$('focusAuto').addEventListener('click', () => {
  $('focusAuto').classList.add('on');
  focus();
});

document.querySelectorAll('#zoom button').forEach(b => b.addEventListener('click', () => {
  zoom = Number(b.dataset.z);
  localStorage.setItem('zoom', zoom);
  history = [];
  applyZoom();
}));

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
  } catch { toast('Tuto kameru nelze použít'); }
});

let toastT;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2000);
}

let torchOn = false;
$('torch').addEventListener('click', async () => {
  torchOn = !torchOn;
  try {
    await track.applyConstraints({ advanced: [{ torch: torchOn }] });
    $('torch').classList.toggle('on', torchOn);
  } catch { torchOn = false; }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
startCamera();
