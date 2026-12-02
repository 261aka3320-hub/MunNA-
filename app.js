const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d'), HAS_FILTER = 'filter' in ctx;
const CANVASES = { '9:16 Reels/Shorts': [720, 1280], '16:9 YouTube': [1280, 720], '1:1 Square': [1080, 1080], '4:5 Instagram': [1080, 1350] };
const FILTERS = { 'None': 'none', 'Black & White': 'grayscale(1)', 'Sepia': 'sepia(1)', 'Warm': 'sepia(.35) saturate(1.3) hue-rotate(-10deg)', 'Cool': 'saturate(1.1) hue-rotate(15deg) brightness(1.05)', 'Bright': 'brightness(1.25)', 'Dark': 'brightness(.7)', 'High Contrast': 'contrast(1.4)', 'Vivid': 'saturate(1.7)', 'Blur': 'blur(4px)', 'Vintage': 'sepia(.6) contrast(1.1) brightness(.9)', 'Invert': 'invert(1)' };
const STYLES = {
  'Classic White': { fill: '#fff', stroke: '#000', sw: 3 }, 'Neon Pink': { fill: '#fff', stroke: '#ff1493', sw: 2, glow: '#ff1493' },
  'Neon Blue': { fill: '#fff', stroke: '#00c8ff', sw: 2, glow: '#00c8ff' }, 'Karaoke Yellow': { fill: '#ffeb3b', stroke: '#000', sw: 5 },
  'Gold': { fill: '#ffd700', stroke: '#5a3200', sw: 3 }, 'Boxed': { fill: '#fff', box: 'rgba(0,0,0,.7)' },
  'Minimal Shadow': { fill: '#fff', shadow: true }, 'Bold Red': { fill: '#ff3c3c', stroke: '#fff', sw: 4, big: 1.25 }
};
const CLIP_FX = ['None', 'Zoom In', 'Zoom Out', 'Spin In', 'Shake', 'Flip In', 'Pulse', 'Swing', 'Glitch'];
const TXT_FX = ['Pop', 'Fade', 'Slide Up', 'Typewriter', 'Bounce', 'Shake', 'Zoom', 'Spin', 'Pulse'];
const EMOJIS = '😀😂😍🥳😎🔥❤️⭐✨🎵🎶🎤💃🕺🎉👑🌸🌺🪔🙏🌈💥👍🎬📸'.match(/\p{Extended_Pictographic}\uFE0F?/gu);
const ease = x => 1 - Math.pow(1 - x, 3), back = x => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2);

let items = [], lines = [], stickers = [], scrubT = .5, running = false, stopFlag = false, hasSong = false, drag = null, songS = 0, songE = 0, songDur = 0, runT = 0, syncMode = false, syncIdx = 0;
let actx, dest, musicEl, musicGain;

/* ---------- small UI helpers ---------- */
const el = (t, a = {}, ...k) => { const e = Object.assign(document.createElement(t), a); k.forEach(c => e.append(c)); return e; };
const btn = (t, fn) => el('button', { textContent: t, onclick: fn });
const lab = (t, x) => el('label', {}, t, x);
const numIn = (v, fn) => el('input', { type: 'number', min: 0, step: .1, placeholder: 'auto', value: v == null ? '' : v, onchange: e => fn(parseFloat(e.target.value) || 0) });
const sel = (opts, v, fn) => { const s = el('select'); opts.forEach(o => s.append(new Option(o, o, false, o === v))); s.onchange = () => fn(s.value); return s; };
const rt = x => +(+x).toFixed(1);
const nowT = () => running ? runT : scrubT;
const tIn = (get, set) => { const i = numIn(rt(get()), v => set(v)); return el('div', { className: 'tin' }, i, btn('⏲', () => { const v = rt(nowT()); set(v); i.value = v; })); };
const clipStart = n => items.slice(0, n).reduce((a, it) => a + dur(it), 0);
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
for (const [id, o] of [['filter', FILTERS], ['canvas', CANVASES]]) $(id).innerHTML = Object.keys(o).map(k => `<option>${k}</option>`).join('');
$('emojis').append(...EMOJIS.map(e => btn(e, () => { stickers.push({ emo: e, x: .5, y: .4, size: .2, s: +scrubT.toFixed(1), e: +(scrubT + 3).toFixed(1) }); renderStickers(); showFrame(); })));
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== 'p-' + b.dataset.t);
});

/* ---------- timing ---------- */
const speed = () => +$('speed').value;
const dur = it => it.type === 'image' ? (it.len || +$('psec').value) : Math.max(.2, (it.len || (it.el.duration - (it.start || 0))) / speed());
const total = () => items.reduce((s, it) => s + dur(it), 0);
function refresh() {
  const T = total(); $('scrub').max = Math.max(T, 1); scrubT = Math.min(scrubT, Math.max(T, 1));
  $('scrub').value = scrubT; $('time').textContent = fmt(scrubT) + ' / ' + fmt(T); showFrame();
}
function setCanvas() { const [w, h] = CANVASES[$('canvas').value]; cv.width = w; cv.height = h; refresh(); }
$('canvas').onchange = setCanvas; $('speed').onchange = $('psec').onchange = refresh;
['filter', 'pos', 'tsize', 'fade'].forEach(id => $(id).oninput = () => showFrame());
$('scrub').oninput = e => { scrubT = +e.target.value; $('time').textContent = fmt(scrubT) + ' / ' + fmt(total()); showFrame(); };

/* ---------- adding media ---------- */
const VID_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|3gp|mpg|mpeg|wmv|flv|ogv)$/i, IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;
function addFile(f) {
  const url = URL.createObjectURL(f);
  const isVid = f.type.startsWith('video') || (!f.type.startsWith('image') && VID_EXT.test(f.name));
  const isImg = f.type.startsWith('image') || (!f.type && IMG_EXT.test(f.name));
  if (isVid) {
    const v = document.createElement('video');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
    document.body.appendChild(v);
    const it = { type: 'video', el: v, name: f.name, fx: 'None' }; let added = false;
    const done = () => { if (added || !v.videoWidth) return; added = true; it.w = v.videoWidth; it.h = v.videoHeight; items.push(it); renderClips(); $('status').textContent = 'Added: ' + f.name; refresh(); };
    v.onerror = () => alert('Your browser cannot play "' + f.name + '". Please use an MP4 (H.264) video.');
    v.onloadedmetadata = done; v.oncanplay = done;
    v.onloadeddata = () => { done(); try { v.currentTime = 0.1; } catch (e) {} showFrame(); };
    v.onseeked = () => showFrame();
    v.src = url; v.load();
  } else if (isImg) {
    const im = new Image();
    im.onload = () => { items.push({ type: 'image', el: im, name: f.name, fx: 'None' }); renderClips(); $('status').textContent = 'Added: ' + f.name; refresh(); };
    im.onerror = () => alert('Cannot open photo "' + f.name + '". HEIC may not work here - use JPG or PNG.');
    im.src = url;
  } else alert('Unsupported file: ' + f.name);
}
$('files').onchange = e => { const fs = Array.from(e.target.files); if (fs.length) $('status').textContent = 'Loading ' + fs.length + ' file(s)...'; fs.forEach(addFile); e.target.value = ''; };

/* ---------- editor lists ---------- */
function mv(i, d) { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; renderClips(); refresh(); }
function renderClips() {
  const ul = $('clips'); ul.innerHTML = '';
  items.forEach((it, i) => {
    const g = el('div', { className: 'grid' });
    if (it.type === 'video') g.append(lab('Start s', numIn(it.start, v => { it.start = v; refresh(); })));
    g.append(lab('Length s', el('div', { className: 'tin' }, numIn(it.len, v => { it.len = v || null; refresh(); }), btn('⏲', () => { const L = Math.max(.2, nowT() - clipStart(i)); it.len = rt(it.type === 'video' ? L * speed() : L); renderClips(); refresh(); }))), lab('Twist effect', sel(CLIP_FX, it.fx, v => { it.fx = v; showFrame(); })));
    ul.append(el('li', { className: 'card' }, el('div', { className: 'top' }, el('span', { textContent: (it.type === 'video' ? '🎞 ' : '🖼 ') + it.name }), btn('↑', () => mv(i, -1)), btn('↓', () => mv(i, 1)), btn('✕', () => { items.splice(i, 1); renderClips(); refresh(); })), g));
  });
}
$('addline').onclick = () => {
  const s = lines.length ? lines[lines.length - 1].e : +scrubT.toFixed(1);
  lines.push({ text: 'Type your lyric', s, e: +(s + 2).toFixed(1), fx: 'Pop', style: 'Classic White' });
  scrubT = s; renderLines(); refresh();
};
function renderLines() {
  const ul = $('lines'); ul.innerHTML = ''; const off = l => l.song ? songS : 0;
  lines.forEach((l, i) => ul.append(el('li', { className: 'card' },
    el('div', { className: 'top' }, el('input', { value: l.text, placeholder: 'Lyric text (Telugu ok)', oninput: e => { l.text = e.target.value; showFrame(); } }), btn('✕', () => { lines.splice(i, 1); renderLines(); showFrame(); })),
    el('div', { className: 'grid' }, lab('Start s', tIn(() => l.s - off(l), v => { l.s = rt(v + off(l)); showFrame(); })), lab('End s', tIn(() => l.e - off(l), v => { l.e = rt(v + off(l)); showFrame(); })),
      lab('Effect', sel(TXT_FX, l.fx, v => { l.fx = v; showFrame(); })), lab('Style', sel(Object.keys(STYLES), l.style, v => { l.style = v; showFrame(); }))))));
}
function renderStickers() {
  const ul = $('stk'); ul.innerHTML = '';
  stickers.forEach((s, i) => ul.append(el('li', { className: 'card' },
    el('div', { className: 'top' }, el('span', { className: 'emo', textContent: s.emo }), btn('✕', () => { stickers.splice(i, 1); renderStickers(); showFrame(); })),
    el('div', { className: 'grid' }, lab('Start s', tIn(() => s.s, v => { s.s = v; showFrame(); })), lab('End s', tIn(() => s.e, v => { s.e = v; showFrame(); })),
      lab('Size %', numIn(Math.round(s.size * 100), v => { s.size = (v || 20) / 100; showFrame(); }))))));
}
cv.onpointerdown = e => {
  if (running) return;
  const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  for (let i = stickers.length - 1; i >= 0; i--) {
    const s = stickers[i];
    if (scrubT >= s.s && scrubT < s.e && Math.hypot((x - s.x) * cv.width, (y - s.y) * cv.height) < s.size * cv.width * .6) { drag = { s, dx: s.x - x, dy: s.y - y }; cv.setPointerCapture(e.pointerId); break; }
  }
};
cv.onpointermove = e => { if (!drag || running) return; const r = cv.getBoundingClientRect(); drag.s.x = (e.clientX - r.left) / r.width + drag.dx; drag.s.y = (e.clientY - r.top) / r.height + drag.dy; showFrame(); };
cv.onpointerup = () => { drag = null; };

/* ---------- drawing ---------- */
function fitImage(it) {
  const W = cv.width, H = cv.height, key = W + 'x' + H;
  if (it.cache && it.key === key) return it.cache;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), im = it.el, cover = Math.max(W / im.width, H / im.height), fit = Math.min(W / im.width, H / im.height);
  if ('filter' in g) g.filter = 'blur(30px)';
  g.drawImage(im, (W - im.width * cover) / 2, (H - im.height * cover) / 2, im.width * cover, im.height * cover);
  if ('filter' in g) g.filter = 'none'; else { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, W, H); }
  g.drawImage(im, (W - im.width * fit) / 2, (H - im.height * fit) / 2, im.width * fit, im.height * fit);
  it.cache = c; it.key = key; return c;
}
function drawMedia(it, t, d) {
  const W = cv.width, H = cv.height, p = t / d; let sc = 1, rot = 0, dx = 0, dy = 0, sx = 1;
  switch (it.fx) {
    case 'Zoom In': sc = 1 + .2 * p; break; case 'Zoom Out': sc = 1.2 - .2 * p; break;
    case 'Spin In': { const k = Math.max(0, 1 - t / .8); rot = k * k * Math.PI * 2; sc = 1 + k * .3; break; }
    case 'Shake': dx = Math.sin(t * 40) * W * .01; dy = Math.cos(t * 47) * H * .006; sc = 1.04; break;
    case 'Flip In': sx = Math.max(.02, Math.sin(Math.min(1, t / .6) * Math.PI / 2)); break;
    case 'Pulse': sc = 1 + .05 * Math.sin(t * 8); break; case 'Swing': rot = Math.sin(t * 2.5) * .06; sc = 1.1; break;
    case 'Glitch': if (Math.floor(t * 12) % 3 === 0) { dx = (Math.random() - .5) * W * .05; dy = (Math.random() - .5) * H * .01; } sc = 1.05; break;
    default: if (it.type === 'image') sc = 1 + .05 * p;
  }
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(rot); ctx.scale(sc * sx, sc); ctx.translate(-W / 2 + dx, -H / 2 + dy);
  if (it.type === 'image') ctx.drawImage(fitImage(it), 0, 0);
  else { const s = Math.min(W / it.w, H / it.h); ctx.drawImage(it.el, (W - it.w * s) / 2, (H - it.h * s) / 2, it.w * s, it.h * s); }
  ctx.restore();
}
function drawSticker(s, gt) {
  const W = cv.width, H = cv.height, lt = gt - s.s, k = Math.min(1, lt / .35);
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, (s.e - gt) / .2));
  ctx.translate(s.x * W, s.y * H); ctx.rotate(Math.sin(lt * 3) * .08); ctx.scale(back(k) * (1 + .04 * Math.sin(lt * 5)), back(k) * (1 + .04 * Math.sin(lt * 5)));
  ctx.font = `${s.size * W}px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s.emo, 0, 0); ctx.restore();
}
function drawLine(l, gt, s0, e0) {
  const st = STYLES[l.style] || STYLES['Classic White'], W = cv.width, H = cv.height, lt = gt - s0, d = e0 - s0, k = Math.min(1, lt / .4);
  const size = Math.round(W / 16 * (st.big || 1) * $('tsize').value / 100);
  ctx.save(); ctx.font = `800 ${size}px "Noto Sans Telugu","Segoe UI",Arial,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const rows = []; let cur = '';
  for (const w of l.text.split(/\s+/)) { const t = (cur + ' ' + w).trim(); if (ctx.measureText(t).width <= W * .88 || !cur) cur = t; else { rows.push(cur); cur = w; } }
  rows.push(cur);
  let a = Math.max(0, Math.min(1, lt / .2, (d - lt) / .2)), sc = 1, rot = 0, dx = 0, dy = 0, show = 1e9;
  switch (l.fx) {
    case 'Pop': sc = .3 + .7 * back(k); break; case 'Slide Up': dy = (1 - ease(k)) * H * .06; break;
    case 'Typewriter': show = Math.ceil(l.text.length * Math.min(1, lt / (d * .6))); break;
    case 'Bounce': dy = -Math.abs(Math.sin(lt * 7)) * H * .03 * Math.max(0, 1 - lt / 1.2); break;
    case 'Shake': dx = Math.sin(lt * 45) * W * .008; break; case 'Zoom': sc = 1.8 - .8 * ease(k); break;
    case 'Spin': rot = (1 - ease(k)) * Math.PI * 2; sc = .5 + .5 * ease(k); break; case 'Pulse': sc = 1 + .07 * Math.sin(lt * 8); break;
  }
  const lh = size * 1.3, bh = rows.length * lh, pos = $('pos').value;
  const y0 = pos === 'top' ? H * .1 + bh / 2 : pos === 'center' ? H / 2 : H * .82 - bh / 2;
  ctx.globalAlpha = a; ctx.translate(W / 2 + dx, y0 + dy); ctx.rotate(rot); ctx.scale(sc, sc);
  if (st.box) { const mw = Math.max(...rows.map(x => ctx.measureText(x).width)) + 44; ctx.fillStyle = st.box; ctx.fillRect(-mw / 2, -bh / 2 - 8, mw, bh + 16); }
  let left = show;
  rows.forEach((ln, i) => {
    const txt = ln.slice(0, Math.max(0, left)); left -= ln.length + 1; if (!txt) return;
    const y = -bh / 2 + lh * (i + .5); ctx.save();
    if (st.glow) { ctx.shadowColor = st.glow; ctx.shadowBlur = size * .6; }
    if (st.shadow) { ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 6; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 3; }
    if (st.stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = st.sw * size / 20 + 2; ctx.strokeStyle = st.stroke; ctx.strokeText(txt, 0, y); }
    ctx.fillStyle = st.fill; ctx.fillText(txt, 0, y); ctx.restore();
  });
  ctx.restore();
}
function frame(it, t, d, gt, noFade) {
  const W = cv.width, H = cv.height;
  ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (it) {
    ctx.globalAlpha = $('fade').checked && !noFade ? Math.max(0, Math.min(1, t / .4, (d - t) / .4)) : 1;
    if (HAS_FILTER) ctx.filter = FILTERS[$('filter').value];
    drawMedia(it, t, d); ctx.filter = 'none'; ctx.globalAlpha = 1;
  }
  stickers.forEach(s => { if (gt >= s.s && gt < s.e) drawSticker(s, gt); });
  lines.forEach(l => { const o = l.song ? songS : 0, s0 = l.s - o, e0 = l.e - o; if (l.text && gt >= s0 && gt < e0) drawLine(l, gt, s0, e0); });
}
function locate(T) {
  let a = 0;
  for (const it of items) { const d = dur(it); if (T < a + d) return { it, t: T - a, d }; a += d; }
  const it = items[items.length - 1]; return it ? { it, t: Math.max(0, dur(it) - .01), d: dur(it) } : null;
}
function showFrame() {
  if (running) return;
  const L = locate(scrubT);
  if (L && L.it.type === 'video') { const want = (L.it.start || 0) + L.t * speed(); if (Math.abs(L.it.el.currentTime - want) > .05) try { L.it.el.currentTime = want; } catch (e) {} }
  L ? frame(L.it, L.t, L.d, scrubT, true) : frame(null, 0, 1, scrubT, true);
}

/* ---------- audio ---------- */
function ensureAudio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)(); dest = actx.createMediaStreamDestination();
    musicEl = new Audio(); musicEl.preload = 'auto'; const s = actx.createMediaElementSource(musicEl);
    musicGain = actx.createGain(); s.connect(musicGain); musicGain.connect(dest); musicGain.connect(actx.destination);
    musicEl.ontimeupdate = () => { if (!running && songE && musicEl.currentTime >= songE) musicEl.pause(); };
  }
  actx.resume();
}
function prepVideoAudio(it) {
  if (it.type !== 'video') return;
  if (!it.gain) { const s = actx.createMediaElementSource(it.el); it.gain = actx.createGain(); s.connect(it.gain); it.gain.connect(dest); it.gain.connect(actx.destination); }
  it.gain.gain.value = $('keep').checked ? 1 : 0;
}
function setSong(url, name, query) {
  ensureAudio(); musicEl.src = url; hasSong = true; songS = 0; songE = 0; songDur = 0; $('songname').textContent = '🎵 ' + name;
  $('lq').value = query || name.replace(/\.[^.]+$/, '').replace(/[_\-]+/g, ' ').replace(/\(.*?\)|\[.*?\]/g, '').trim();
  musicEl.onloadedmetadata = () => { songDur = musicEl.duration; songE = songDur; renderSongPart(); refresh(); };
  renderSongPart(); findLyrics(true);
}
$('song').onchange = e => { const f = e.target.files[0]; if (f) setSong(URL.createObjectURL(f), f.name); };
$('search').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return; $('results').innerHTML = '<li>Searching...</li>';
  try {
    const r = await (await fetch('https://itunes.apple.com/search?entity=song&limit=10&term=' + encodeURIComponent(q))).json();
    $('results').innerHTML = '';
    r.results.forEach(t => $('results').append(el('li', { className: 'card' }, el('div', { className: 'top' }, el('span', { textContent: t.trackName + ' - ' + t.artistName }),
      btn('Use', async () => { try { const b = await (await fetch(t.previewUrl)).blob(); setSong(URL.createObjectURL(b), t.trackName + ' (30s preview)', t.trackName + ' ' + t.artistName); } catch { alert('This preview cannot be loaded. Pick a song file instead.'); } })))));
    if (!r.results.length) $('results').innerHTML = '<li>No results</li>';
  } catch { $('results').innerHTML = '<li>Search failed. Check internet.</li>'; }
};
$('spbtn').onclick = () => {
  const m = $('sp').value.match(/track\/([A-Za-z0-9]+)/);
  $('spembed').innerHTML = m ? `<iframe src="https://open.spotify.com/embed/track/${m[1]}" height="152" allow="encrypted-media"></iframe>` : '<small>Paste a link like open.spotify.com/track/...</small>';
};

/* ---------- lyrics from song, song part, tap-sync ---------- */
async function findLyrics(auto) {
  const q = $('lq').value.trim(); if (!q) return; $('lres').innerHTML = '<li><small>Searching lyrics...</small></li>';
  try {
    const r = await (await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q))).json();
    const ok = r.filter(x => x.syncedLyrics || x.plainLyrics); $('lres').innerHTML = '';
    if (!ok.length) { $('lres').innerHTML = '<li><small>No lyrics found. Paste the lyrics below.</small></li>'; return; }
    if (auto && !lines.length) { useLyrics(ok[0]); $('status').textContent = 'Lyrics added automatically: ' + ok[0].trackName + ' (check it matches)'; }
    ok.slice(0, 6).forEach(x => $('lres').append(el('li', { className: 'card' }, el('div', { className: 'top' }, el('span', { textContent: x.trackName + ' - ' + x.artistName + (x.syncedLyrics ? ' ⏱' : '') }), btn('Use', () => useLyrics(x))))));
  } catch { $('lres').innerHTML = '<li><small>Could not reach the lyrics service. Paste the lyrics below.</small></li>'; }
}
const useLyrics = x => importText(x.syncedLyrics || x.plainLyrics);
function importText(raw) {
  const lrc = []; raw.split('\n').forEach(ln => { const m = ln.trim().match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/); if (m) lrc.push([+m[1] * 60 + +m[2], m[3]]); });
  lines = []; const add = (text, s, e) => lines.push({ text, s: rt(s), e: rt(e), fx: TXT_FX[lines.length % TXT_FX.length], style: 'Classic White', song: true });
  if (lrc.length) lrc.forEach(([s, t], i) => t && add(t, s, i + 1 < lrc.length ? lrc[i + 1][0] : s + 4));
  else { const rows = raw.split('\n').map(x => x.trim()).filter(x => x && !/^\[.*\]$/.test(x)), step = ((songE || 30) - songS) / Math.max(1, rows.length); rows.forEach((t, i) => add(t, songS + i * step, songS + (i + 1) * step)); }
  renderLines(); refresh();
}
$('lfind').onclick = () => findLyrics(false);
$('ladd').onclick = () => { if ($('lpaste').value.trim()) importText($('lpaste').value); };
function renderSongPart() {
  $('songpart').hidden = !hasSong; if (!hasSong || !songDur) return;
  $('sstart').max = $('send').max = songDur; $('sstart').value = songS; $('send').value = songE;
  $('ps').textContent = fmt(songS) + ' (' + songS.toFixed(1) + 's)'; $('pe').textContent = fmt(songE) + ' (' + songE.toFixed(1) + 's)';
}
const setPart = (a, b) => { songS = Math.max(0, Math.min(a, songDur - 1)); songE = Math.min(songDur, Math.max(b, songS + 1)); renderSongPart(); renderLines(); refresh(); };
$('sstart').onchange = e => { setPart(+e.target.value, songE); musicEl.currentTime = songS; };
$('send').onchange = e => setPart(songS, +e.target.value);
$('markS').onclick = () => setPart(musicEl.currentTime, songE);
$('markE').onclick = () => setPart(songS, musicEl.currentTime);
$('listen').onclick = () => { ensureAudio(); if (!musicEl.paused) return musicEl.pause(); if (musicEl.currentTime < songS || musicEl.currentTime >= songE) musicEl.currentTime = songS; musicEl.play(); };
$('fitc').onclick = () => {
  const seg = (songE || songDur) - songS, ph = items.filter(i => i.type === 'image'); if (!seg || !ph.length) return;
  const vids = items.filter(i => i.type === 'video').reduce((a, i) => a + dur(i), 0);
  ph.forEach(i => i.len = Math.max(.5, rt((seg - vids) / ph.length))); renderClips(); refresh();
};
$('tapsync').onclick = () => {
  if (running) return; if (!lines.length) return alert('Add or find lyrics first.');
  syncMode = true; syncIdx = 0; $('tap').hidden = false; $('tap').textContent = '👆 TAP: ' + lines[0].text; run(false);
};
$('tap').onclick = () => {
  if (!syncMode) return; const t = rt(runT), l = lines[syncIdx];
  l.s = t; l.e = rt(t + 2.5); l.song = false; if (syncIdx > 0) lines[syncIdx - 1].e = t; syncIdx++;
  if (syncIdx >= lines.length) { syncMode = false; $('tap').hidden = true; renderLines(); } else $('tap').textContent = '👆 TAP: ' + lines[syncIdx].text;
};

/* ---------- play / export ---------- */
async function runInner(rec) {
  if (!items.length) return alert('Add photos or videos first.');
  running = true; stopFlag = false; ensureAudio(); items.forEach(prepVideoAudio); musicGain.gain.value = $('vol').value / 100;
  const T = total(); let recorder, chunks = [];
  if (rec) {
    const stream = cv.captureStream(30); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    const mime = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5e6 } : {});
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data); recorder.start(500);
  }
  if (hasSong) { musicEl.currentTime = songS; musicEl.play(); }
  const segLen = hasSong && songE ? songE - songS : 1e9; let mDone = false;
  let gt = 0;
  for (const it of items) {
    if (stopFlag) break;
    const d = dur(it), t0 = performance.now();
    if (it.type === 'video') {
      if (it.el.readyState < 2) await new Promise(r => it.el.addEventListener('loadeddata', r, { once: true }));
      it.el.currentTime = it.start || 0; it.el.playbackRate = speed(); await it.el.play();
    }
    await new Promise(res => (function f() {
      const t = (performance.now() - t0) / 1000;
      if (stopFlag || t >= d) return res();
      frame(it, t, d, gt + t); runT = gt + t; if (hasSong && !mDone && runT >= segLen) { musicEl.pause(); mDone = true; } $('scrub').value = gt + t; $('time').textContent = fmt(gt + t) + ' / ' + fmt(T);
      $('status').textContent = (rec ? 'Exporting... ' : 'Playing... ') + Math.round((gt + t) / T * 100) + '% (keep this tab open)';
      requestAnimationFrame(f);
    })());
    if (it.type === 'video') it.el.pause();
    gt += d;
  }
  if (hasSong) musicEl.pause();
  if (rec) {
    await new Promise(r => { recorder.onstop = r; recorder.stop(); });
    const type = recorder.mimeType || 'video/webm', a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type })); a.download = 'M-edits-video.' + (type.includes('mp4') ? 'mp4' : 'webm'); a.click();
    $('status').textContent = 'Done! Your video was downloaded.';
  } else $('status').textContent = 'Preview finished.';
}
async function run(rec) {
  if (running) return;
  try { await runInner(rec); }
  catch (err) { alert('Problem: ' + (err && err.message || err)); $('status').textContent = 'Stopped because of an error.'; }
  finally { running = false; stopFlag = false; syncMode = false; $('tap').hidden = true; renderLines(); if (hasSong && musicEl) musicEl.pause(); items.forEach(i => i.type === 'video' && i.el.pause()); scrubT = 0; refresh(); }
}
$('play').onclick = () => run(false); $('export').onclick = () => run(true); $('stop').onclick = () => { stopFlag = true; };

/* ---------- install as app (PWA) ---------- */
let deferredPrompt;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('install').hidden = false; });
$('install').onclick = async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('install').hidden = true; };
window.addEventListener('appinstalled', () => { $('install').hidden = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

/* ---------- AI prompt editing (works in any language) ---------- */
const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
$('aikey').value = store.get('medits_key'); $('aimodel').value = store.get('medits_model') || 'claude-haiku-5-5';
$('aikey').onchange = () => store.set('medits_key', $('aikey').value.trim()); $('aimodel').onchange = () => store.set('medits_model', $('aimodel').value.trim());
const AI_SYSTEM = `You are the editing assistant inside a mobile video editor called M-edits. The user writes in ANY language. Turn the request into editor actions and reply with ONLY one JSON object, no markdown:
{"say":"one or two short sentences in the user's own language","actions":[ ... ]}
All times are seconds on the final video timeline. Clip, lyric and sticker numbers (n) start at 1. Allowed actions:
{"op":"setFilter","value":one of ${JSON.stringify(Object.keys(FILTERS))}}
{"op":"setCanvas","value":one of ${JSON.stringify(Object.keys(CANVASES))}}
{"op":"setSpeed","value":0.25-3} {"op":"setPhotoSeconds","value":1-10} {"op":"setTextSize","value":60-160} {"op":"setLyricPosition","value":"top|center|bottom"}
{"op":"setFade","value":true|false} {"op":"setVolume","value":0-200} {"op":"keepOriginalAudio","value":true|false}
{"op":"clip","index":n or "all","twist":one of ${JSON.stringify(CLIP_FX)},"seconds":number,"videoStart":number}  (every field except index is optional)
{"op":"addLyric","text":"...","start":s,"end":s,"effect":one of ${JSON.stringify(TXT_FX)},"style":one of ${JSON.stringify(Object.keys(STYLES))}}
{"op":"editLyric","index":n, plus any of text,start,end,effect,style} {"op":"removeLyric","index":n} {"op":"clearLyrics"}
{"op":"addSticker","emoji":"🔥","start":s,"end":s,"x":0-1,"y":0-1,"size":0.05-0.6} {"op":"removeSticker","index":n} {"op":"clearStickers"}
Rules: only use the actions above. Do not touch things the user did not ask for. If the request needs pixel-level AI (changing objects or people in a picture, removing backgrounds, generating new images or video), do NOT pretend: return "actions":[] and say honestly that this editor cannot do it yet, then suggest the closest thing it can do. You may be shown the current frame; use it to match mood and colours.`;
let undoSnap = null;
const UI_IDS = ['filter', 'canvas', 'pos', 'psec', 'speed', 'tsize', 'vol'];
const snap = () => ({ order: items.slice(), props: items.map(i => [i.fx, i.len, i.start]), lines: JSON.parse(JSON.stringify(lines)), stickers: JSON.parse(JSON.stringify(stickers)), ui: UI_IDS.map(id => $(id).value), fade: $('fade').checked, keep: $('keep').checked });
function restore(sn) {
  items = sn.order.slice(); items.forEach((i, n) => { [i.fx, i.len, i.start] = sn.props[n]; });
  lines = sn.lines; stickers = sn.stickers; UI_IDS.forEach((id, n) => $(id).value = sn.ui[n]); $('fade').checked = sn.fade; $('keep').checked = sn.keep;
  renderClips(); renderLines(); renderStickers(); setCanvas();
}
const stateForAI = () => ({
  totalSeconds: rt(total()), currentTime: rt(scrubT), filter: $('filter').value, canvas: $('canvas').value, speed: speed(), photoSecondsDefault: +$('psec').value,
  textSize: +$('tsize').value, lyricPosition: $('pos').value, fadeBetweenClips: $('fade').checked, musicVolume: +$('vol').value, keepOriginalAudio: $('keep').checked, hasSong,
  clips: items.map((it, i) => ({ n: i + 1, type: it.type, name: it.name, seconds: rt(dur(it)), twist: it.fx || 'None', videoStart: it.start || 0 })),
  lyrics: lines.map((l, i) => { const o = l.song ? songS : 0; return { n: i + 1, text: l.text, start: rt(l.s - o), end: rt(l.e - o), effect: l.fx, style: l.style }; }),
  stickers: stickers.map((s, i) => ({ n: i + 1, emoji: s.emo, start: s.s, end: s.e, x: rt(s.x), y: rt(s.y), size: rt(s.size) }))
});
const clamp = (v, a, b) => Math.min(b, Math.max(a, +v)), pick = (v, list) => list.find(x => x.toLowerCase() === String(v).toLowerCase());
function applyActions(acts) {
  const log = [], setR = (id, v, lo, hi, name) => { $(id).value = clamp(v, lo, hi); log.push(name + ': ' + $(id).value); };
  for (const a of acts) {
    try {
      switch (a.op) {
        case 'setFilter': { const v = pick(a.value, Object.keys(FILTERS)); if (v) { $('filter').value = v; log.push('Filter: ' + v); } break; }
        case 'setCanvas': { const v = pick(a.value, Object.keys(CANVASES)); if (v) { $('canvas').value = v; setCanvas(); log.push('Canvas: ' + v); } break; }
        case 'setSpeed': setR('speed', a.value, .25, 3, 'Speed'); break;
        case 'setPhotoSeconds': setR('psec', a.value, 1, 10, 'Seconds per photo'); break;
        case 'setTextSize': setR('tsize', a.value, 60, 160, 'Text size'); break;
        case 'setVolume': setR('vol', a.value, 0, 200, 'Music volume'); break;
        case 'setLyricPosition': { const v = pick(a.value, ['bottom', 'center', 'top']); if (v) { $('pos').value = v; log.push('Lyric position: ' + v); } break; }
        case 'setFade': $('fade').checked = !!a.value; log.push('Fade: ' + (a.value ? 'on' : 'off')); break;
        case 'keepOriginalAudio': $('keep').checked = !!a.value; log.push('Original sound: ' + (a.value ? 'on' : 'off')); break;
        case 'clip': {
          const idx = a.index === 'all' ? items.map((_, i) => i) : [Math.round(a.index) - 1];
          idx.forEach(i => { const it = items[i]; if (!it) return; const fx = a.twist && pick(a.twist, CLIP_FX); if (fx) it.fx = fx;
            if (a.seconds != null) it.len = rt(clamp(a.seconds, .2, 600) * (it.type === 'video' ? speed() : 1));
            if (a.videoStart != null && it.type === 'video') it.start = rt(clamp(a.videoStart, 0, Math.max(0, it.el.duration - .2))); });
          log.push('Clip ' + a.index + ' updated'); break;
        }
        case 'addLyric': { const st = rt(clamp(a.start ?? 0, 0, 1e4)); let en = rt(clamp(a.end ?? st + 2, 0, 1e4)); if (en <= st) en = rt(st + 2);
          lines.push({ text: String(a.text || '').slice(0, 200), s: st, e: en, fx: pick(a.effect, TXT_FX) || 'Pop', style: pick(a.style, Object.keys(STYLES)) || 'Classic White' }); log.push('Lyric added: ' + a.text); break; }
        case 'editLyric': { const l = lines[Math.round(a.index) - 1]; if (!l) break; const o = l.song ? songS : 0;
          if (a.text != null) l.text = String(a.text).slice(0, 200); if (a.start != null) l.s = rt(+a.start + o); if (a.end != null) l.e = rt(+a.end + o);
          l.fx = pick(a.effect, TXT_FX) || l.fx; l.style = pick(a.style, Object.keys(STYLES)) || l.style; log.push('Lyric ' + a.index + ' changed'); break; }
        case 'removeLyric': lines.splice(Math.round(a.index) - 1, 1); log.push('Lyric ' + a.index + ' removed'); break;
        case 'clearLyrics': lines = []; log.push('All lyrics cleared'); break;
        case 'addSticker': { const st = rt(clamp(a.start ?? 0, 0, 1e4));
          stickers.push({ emo: String(a.emoji || '⭐').slice(0, 8), x: clamp(a.x ?? .5, 0, 1), y: clamp(a.y ?? .4, 0, 1), size: clamp(a.size ?? .2, .05, .6), s: st, e: rt(clamp(a.end ?? st + 3, st + .2, 1e4)) }); log.push('Sticker added: ' + a.emoji); break; }
        case 'removeSticker': stickers.splice(Math.round(a.index) - 1, 1); log.push('Sticker ' + a.index + ' removed'); break;
        case 'clearStickers': stickers = []; log.push('All stickers cleared'); break;
      }
    } catch (e) {}
  }
  renderClips(); renderLines(); renderStickers(); refresh(); return log;
}
$('aigo').onclick = async () => {
  const key = $('aikey').value.trim(), prompt = $('aiprompt').value.trim();
  if (!prompt) return;
  if (!key) { $('aiout').textContent = 'Open "AI settings" below and paste your Anthropic API key first.'; return; }
  $('aigo').disabled = true; $('aiout').textContent = 'Thinking...';
  try {
    const content = [];
    if ($('aisee').checked && items.length) {
      try { const c = document.createElement('canvas'), k = 512 / Math.max(cv.width, cv.height); c.width = cv.width * k; c.height = cv.height * k; c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
        content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.toDataURL('image/jpeg', .7).split(',')[1] } }); } catch (e) {}
    }
    content.push({ type: 'text', text: 'Current project:\n' + JSON.stringify(stateForAI()) + '\n\nUser request:\n' + prompt });
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: $('aimodel').value.trim() || 'claude-haiku-5-5', max_tokens: 1500, system: AI_SYSTEM, messages: [{ role: 'user', content }] }) });
    const data = await r.json();
    if (!r.ok) throw new Error((data.error && data.error.message) || 'Error ' + r.status);
    const text = data.content.map(c => c.text || '').join(''), j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    undoSnap = snap(); const log = applyActions(Array.isArray(j.actions) ? j.actions.slice(0, 40) : []);
    $('aiout').textContent = (j.say || 'Done') + (log.length ? '\n' + log.map(x => '✓ ' + x).join('\n') : ''); $('aiundo').disabled = false;
  } catch (err) { $('aiout').textContent = 'AI problem: ' + (err.message || err) + '\n(Check the API key, the model name and your internet.)'; }
  $('aigo').disabled = false;
};
$('aiundo').onclick = () => { if (undoSnap) { restore(undoSnap); undoSnap = null; $('aiundo').disabled = true; $('aiout').textContent = 'Undone.'; } };

setCanvas(); // keep last
