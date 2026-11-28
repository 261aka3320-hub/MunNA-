const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const HAS_FILTER = 'filter' in ctx;

const CANVASES = { '9:16 Reels/Shorts': [720, 1280], '16:9 YouTube': [1280, 720], '1:1 Square': [1080, 1080], '4:5 Instagram': [1080, 1350] };
const FILTERS = {
  'None': 'none', 'Black & White': 'grayscale(1)', 'Sepia': 'sepia(1)',
  'Warm': 'sepia(.35) saturate(1.3) hue-rotate(-10deg)', 'Cool': 'saturate(1.1) hue-rotate(15deg) brightness(1.05)',
  'Bright': 'brightness(1.25)', 'Dark': 'brightness(.7)', 'High Contrast': 'contrast(1.4)',
  'Vivid': 'saturate(1.7)', 'Blur': 'blur(4px)', 'Vintage': 'sepia(.6) contrast(1.1) brightness(.9)', 'Invert': 'invert(1)'
};
const STYLES = {
  'Classic White': { fill: '#fff', stroke: '#000', sw: 3 },
  'Neon Pink': { fill: '#fff', stroke: '#ff1493', sw: 2, glow: '#ff1493' },
  'Neon Blue': { fill: '#fff', stroke: '#00c8ff', sw: 2, glow: '#00c8ff' },
  'Karaoke Yellow': { fill: '#ffeb3b', stroke: '#000', sw: 5 },
  'Gold': { fill: '#ffd700', stroke: '#5a3200', sw: 3 },
  'Boxed': { fill: '#fff', box: 'rgba(0,0,0,.7)' },
  'Minimal Shadow': { fill: '#fff', shadow: true },
  'Bold Red': { fill: '#ff3c3c', stroke: '#fff', sw: 4, big: 1.25 }
};
for (const [id, obj] of [['filter', FILTERS], ['canvas', CANVASES], ['style', STYLES]])
  $(id).innerHTML = Object.keys(obj).map(k => `<option>${k}</option>`).join('');

let items = [], lyr = [], running = false, stopFlag = false, hasSong = false;
let actx, dest, musicEl, musicGain;

function setCanvas() { const [w, h] = CANVASES[$('canvas').value]; cv.width = w; cv.height = h; showFrame(); }
$('canvas').onchange = setCanvas;
['filter', 'style', 'pos', 'tsize', 'lyrics'].forEach(id => $(id).oninput = () => showFrame());

/* ---------- media list ---------- */
const VID_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|3gp|mpg|mpeg|wmv|flv|ogv)$/i;
const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;
function addFile(f) {
  const url = URL.createObjectURL(f);
  const isVid = f.type.startsWith('video') || (!f.type.startsWith('image') && VID_EXT.test(f.name));
  const isImg = f.type.startsWith('image') || (!f.type && IMG_EXT.test(f.name));
  if (isVid) {
    const v = document.createElement('video');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
    document.body.appendChild(v);
    const it = { type: 'video', el: v, name: f.name };
    let added = false;
    const done = () => {
      if (added || !v.videoWidth) return; added = true;
      it.w = v.videoWidth; it.h = v.videoHeight; items.push(it); renderList();
      $('status').textContent = 'Added: ' + f.name; showFrame();
    };
    v.onerror = () => alert('Your browser cannot play "' + f.name + '". Please use an MP4 (H.264) video.');
    v.onloadedmetadata = done; v.oncanplay = done;
    v.onloadeddata = () => { done(); try { v.currentTime = 0.1; } catch (e) {} showFrame(); };
    v.onseeked = () => showFrame();
    v.src = url; v.load();
  } else if (isImg) {
    const im = new Image();
    im.onload = () => { items.push({ type: 'image', el: im, name: f.name }); renderList(); $('status').textContent = 'Added: ' + f.name; showFrame(); };
    im.onerror = () => alert('Cannot open photo "' + f.name + '". HEIC photos may not work here - please use JPG or PNG.');
    im.src = url;
  } else {
    alert('Unsupported file: ' + f.name);
  }
}
$('files').onchange = e => {
  const fs = Array.from(e.target.files);
  if (fs.length) $('status').textContent = 'Loading ' + fs.length + ' file(s)...';
  fs.forEach(addFile);
  e.target.value = '';
};
function renderList() {
  $('list').innerHTML = '';
  items.forEach((it, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${it.type === 'video' ? '🎞' : '🖼'} ${it.name}</span>`;
    const num = (ph, val, fn) => { const n = document.createElement('input'); n.type = 'number'; n.min = 0; n.step = .1; n.placeholder = ph; n.title = ph; if (val) n.value = val; n.onchange = () => fn(parseFloat(n.value) || null); li.appendChild(n); };
    if (it.type === 'video') num('start s', it.start, v => it.start = v);
    num('length s', it.len, v => it.len = v);
    [['↑', () => move(i, -1)], ['↓', () => move(i, 1)], ['✕', () => { items.splice(i, 1); renderList(); showFrame(); }]].forEach(([t, fn]) => {
      const b = document.createElement('button'); b.textContent = t; b.onclick = fn; li.appendChild(b);
    });
    $('list').appendChild(li);
  });
}
function move(i, d) { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; renderList(); showFrame(); }

/* ---------- lyrics ---------- */
const secs = s => s.split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);
function parseLyrics(raw, total) {
  const out = [], lrc = [];
  for (let line of raw.split('\n')) {
    line = line.trim(); let m;
    if ((m = line.match(/^\[(\d+:\d+(?:\.\d+)?)\]\s*(.*)/))) lrc.push([secs(m[1]), m[2]]);
    else if ((m = line.match(/^(\d+:\d+(?:\.\d+)?)\s*-\s*(\d+:\d+(?:\.\d+)?)\s+(.*)/))) out.push([secs(m[1]), secs(m[2]), m[3]]);
  }
  lrc.forEach(([s, t], i) => { if (t) out.push([s, i + 1 < lrc.length ? lrc[i + 1][0] : Math.min(s + 4, total), t]); });
  return out.filter(x => x[0] < total);
}
function drawText(text, alpha) {
  const st = STYLES[$('style').value], W = cv.width, H = cv.height;
  const size = Math.round(W / 16 * (st.big || 1) * $('tsize').value / 100);
  ctx.font = `800 ${size}px "Noto Sans Telugu","Segoe UI",Arial,sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = []; let cur = '';
  for (const w of text.split(/\s+/)) {
    const t = (cur + ' ' + w).trim();
    if (ctx.measureText(t).width <= W * .88 || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  lines.push(cur);
  const lh = size * 1.3, bh = lines.length * lh, pos = $('pos').value;
  const y0 = pos === 'top' ? H * .1 + bh / 2 : pos === 'center' ? H / 2 : H * .82 - bh / 2;
  ctx.globalAlpha = alpha;
  if (st.box) {
    const mw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 44;
    ctx.fillStyle = st.box; ctx.fillRect(W / 2 - mw / 2, y0 - bh / 2 - 8, mw, bh + 16);
  }
  lines.forEach((l, i) => {
    const y = y0 - bh / 2 + lh * (i + .5);
    ctx.save();
    if (st.glow) { ctx.shadowColor = st.glow; ctx.shadowBlur = size * .6; }
    if (st.shadow) { ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 6; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 3; }
    if (st.stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = st.sw * size / 20 + 2; ctx.strokeStyle = st.stroke; ctx.strokeText(l, W / 2, y); }
    ctx.fillStyle = st.fill; ctx.fillText(l, W / 2, y);
    ctx.restore();
  });
  ctx.globalAlpha = 1;
}

/* ---------- drawing ---------- */
function fitImage(it) {
  const W = cv.width, H = cv.height, key = W + 'x' + H;
  if (it.cache && it.key === key) return it.cache;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), im = it.el;
  const cover = Math.max(W / im.width, H / im.height), fit = Math.min(W / im.width, H / im.height);
  if ('filter' in g) g.filter = 'blur(30px)';
  g.drawImage(im, (W - im.width * cover) / 2, (H - im.height * cover) / 2, im.width * cover, im.height * cover);
  if ('filter' in g) g.filter = 'none'; else { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, W, H); }
  g.drawImage(im, (W - im.width * fit) / 2, (H - im.height * fit) / 2, im.width * fit, im.height * fit);
  it.cache = c; it.key = key; return c;
}
function frame(it, t, dur, gt, noFade) {
  const W = cv.width, H = cv.height;
  ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  let a = 1;
  if ($('fade').checked && !noFade) a = Math.max(0, Math.min(1, t / .4, (dur - t) / .4));
  ctx.globalAlpha = a;
  if (HAS_FILTER) ctx.filter = FILTERS[$('filter').value];
  if (it.type === 'image') {
    const z = 1 + .05 * t / dur;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.drawImage(fitImage(it), -W / 2, -H / 2); ctx.restore();
  } else {
    const s = Math.min(W / it.w, H / it.h);
    ctx.drawImage(it.el, (W - it.w * s) / 2, (H - it.h * s) / 2, it.w * s, it.h * s);
  }
  ctx.filter = 'none'; ctx.globalAlpha = 1;
  for (const [s, e, text] of lyr)
    if (gt >= s && gt < e) drawText(text, Math.max(0, Math.min(1, (gt - s) / .2, (e - gt) / .2)));
}
function showFrame() {
  if (running) return;
  lyr = parseLyrics($('lyrics').value, 1e9);
  if (!items.length) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  frame(items[0], .5, 10, lyr.length ? lyr[0][0] : 0, true);
}

/* ---------- audio ---------- */
function ensureAudio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    dest = actx.createMediaStreamDestination();
    musicEl = new Audio(); musicEl.preload = 'auto';
    const s = actx.createMediaElementSource(musicEl);
    musicGain = actx.createGain(); s.connect(musicGain); musicGain.connect(dest); musicGain.connect(actx.destination);
  }
  actx.resume();
}
function prepVideoAudio(it) {
  if (it.type !== 'video') return;
  if (!it.gain) {
    const s = actx.createMediaElementSource(it.el);
    it.gain = actx.createGain(); s.connect(it.gain); it.gain.connect(dest); it.gain.connect(actx.destination);
  }
  it.gain.gain.value = $('keep').checked ? 1 : 0;
}
function setSong(url, name) { ensureAudio(); musicEl.src = url; hasSong = true; $('songname').textContent = '🎵 ' + name; }
$('song').onchange = e => { const f = e.target.files[0]; if (f) setSong(URL.createObjectURL(f), f.name); };

$('search').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return;
  $('results').innerHTML = '<li>Searching...</li>';
  try {
    const r = await (await fetch('https://itunes.apple.com/search?entity=song&limit=10&term=' + encodeURIComponent(q))).json();
    $('results').innerHTML = '';
    r.results.forEach(t => {
      const li = document.createElement('li');
      li.innerHTML = `<span>${t.trackName} - ${t.artistName}</span>`;
      const b = document.createElement('button'); b.textContent = 'Use';
      b.onclick = async () => {
        try { const blob = await (await fetch(t.previewUrl)).blob(); setSong(URL.createObjectURL(blob), t.trackName + ' (30s preview)'); }
        catch { alert('This preview cannot be loaded here. Please pick a song file from your phone/computer.'); }
      };
      li.appendChild(b); $('results').appendChild(li);
    });
    if (!r.results.length) $('results').innerHTML = '<li>No results</li>';
  } catch { $('results').innerHTML = '<li>Search failed. Check internet.</li>'; }
};
$('spbtn').onclick = () => {
  const m = $('sp').value.match(/track\/([A-Za-z0-9]+)/);
  $('spembed').innerHTML = m ? `<iframe src="https://open.spotify.com/embed/track/${m[1]}" height="152" allow="encrypted-media"></iframe>` : '<small>Paste a link like open.spotify.com/track/...</small>';
};

/* ---------- play / export ---------- */
const speed = () => +$('speed').value;
const dur = it => it.type === 'image' ? (it.len || +$('psec').value)
  : Math.max(.2, (it.len || (it.el.duration - (it.start || 0))) / speed());
async function runInner(rec) {
  if (!items.length) return alert('Add photos or videos first.');
  running = true; stopFlag = false;
  ensureAudio(); items.forEach(prepVideoAudio); musicGain.gain.value = $('vol').value / 100;
  const total = items.reduce((s, it) => s + dur(it), 0);
  lyr = parseLyrics($('lyrics').value, total);
  let recorder, chunks = [];
  if (rec) {
    const stream = cv.captureStream(30);
    dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    const mime = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5e6 } : {});
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.start(500);
  }
  if (hasSong) { musicEl.currentTime = 0; musicEl.play(); }
  let gt = 0;
  for (const it of items) {
    if (stopFlag) break;
    const d = dur(it), t0 = performance.now();
    if (it.type === 'video') {
      if (it.el.readyState < 2) await new Promise(r => it.el.addEventListener('loadeddata', r, { once: true }));
      it.el.currentTime = it.start || 0;
      it.el.playbackRate = speed();
      await it.el.play();
    }
    await new Promise(res => {
      (function f() {
        const t = (performance.now() - t0) / 1000;
        if (stopFlag || t >= d) return res();
        frame(it, t, d, gt + t);
        $('status').textContent = (rec ? 'Exporting... ' : 'Playing... ') + Math.round((gt + t) / total * 100) + '%  (keep this tab open)';
        requestAnimationFrame(f);
      })();
    });
    if (it.type === 'video') it.el.pause();
    gt += d;
  }
  if (hasSong) musicEl.pause();
  if (rec) {
    await new Promise(r => { recorder.onstop = r; recorder.stop(); });
    const type = recorder.mimeType || 'video/webm';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type }));
    a.download = 'M-edits-video.' + (type.includes('mp4') ? 'mp4' : 'webm');
    a.click();
    $('status').textContent = 'Done! Your video was downloaded.';
  } else $('status').textContent = 'Preview finished.';
}
async function run(rec) {
  if (running) return;
  try { await runInner(rec); }
  catch (err) { alert('Problem: ' + (err && err.message || err)); $('status').textContent = 'Stopped because of an error.'; }
  finally {
    running = false; stopFlag = false;
    if (hasSong && musicEl) musicEl.pause();
    items.forEach(i => i.type === 'video' && i.el.pause());
    showFrame();
  }
}
$('play').onclick = () => run(false);
$('export').onclick = () => run(true);
$('stop').onclick = () => { stopFlag = true; };

/* ---------- install as app (PWA) ---------- */
let deferredPrompt;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('install').hidden = false; });
$('install').onclick = async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('install').hidden = true; };
window.addEventListener('appinstalled', () => { $('install').hidden = true; });
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone) $('ioshint').hidden = false;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

setCanvas(); // first draw: must stay last, after everything above is defined
