import { analyze, orient, decode, formatOhms, formatTol, layout, COLOR } from './analyzer.js';

const $ = id => document.getElementById(id);
const video = $('video'), still = $('still'), guide = $('guide');
const valueEl = $('value'), tolEl = $('tol'), colorsEl = $('colors'), hintEl = $('hint');

const work = document.createElement('canvas');
const wctx = work.getContext('2d', { willReadFrequently: true });

let track = null;
let paused = false;
let history = [];          // posledních pár výsledků kvůli stabilitě
let shownKey = null;

// ---------- kamera ----------
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return fail('Tento prohlížeč neumí použít fotoaparát. Otevři aplikaci přes HTTPS v Chrome nebo Safari.');
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    video.srcObject = stream;
    await video.play();
    track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities?.() || {};
    if (caps.focusMode?.includes('continuous')) {
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    }
    if (caps.torch) $('torch').hidden = false;
    requestAnimationFrame(loop);
  } catch (e) {
    fail('Nepodařilo se spustit fotoaparát.<br><br>Povol přístup ke kameře v nastavení prohlížeče a stránku obnov.<br><small>' + e.name + '</small>');
  }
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
  const g = guide.getBoundingClientRect();
  const inset = 3;                                // nebrat rámeček samotný
  const sx = (g.left + inset - ox) / s, sy = (g.top + inset - oy) / s;
  const sw = (g.width - 2 * inset) / s, sh = (g.height - 2 * inset) / s;
  const outW = Math.min(480, Math.round(sw));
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
  if (n >= 3 && n <= 6 && res.bodyShare > 0.25) {
    const o = orient(res.bands.map(b => b.id), res.bands.map(b => b.center), res.width);
    const d = decode(o.ids);
    if (d && !d.errors.length) result = { key: o.ids.join(','), ids: o.ids, d };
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
  if (e.target.closest('#torch') || !track) return;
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
  }
});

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
