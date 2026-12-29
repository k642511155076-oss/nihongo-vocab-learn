(function () {
'use strict';

/* =========================================================
   Ôn Minna và Kanji N5: flashcard lặp lại ngắt quãng kiểu Anki
   Dữ liệu: vocab.json, kanji.json. Tiến độ lưu trong localStorage.
   ========================================================= */

const MIN = 60000, DAY = 86400000;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const SPEAK_OK = 'speechSynthesis' in window;

const P = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3.2 2-4 .2 1.6 1 2.4 2 2.5C11 9 11 6 12 3z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  play: '<path d="M7 5l12 7-12 7z"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

/* ---------- ngày giờ ---------- */
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); d.setHours(0, 0, 0, 0); return d.getTime(); };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dkey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const tk = () => dkey(Date.now());

/* ---------- lưu trữ ---------- */
const KEY = 'nihongo-srs-v1';
function loadStore() { try { const t = localStorage.getItem(KEY); if (t) return JSON.parse(t); } catch (e) {} return null; }
let S = loadStore() || {};
S.cards = S.cards || {}; S.log = S.log || {};
S.set = Object.assign({ newPerDay: 20, vdir: 'jp', kdir: 'k2m', speak: false, shuffle: false, tab: 'v' }, S.set || {});
let saveTimer = 0;
function flush() { clearTimeout(saveTimer); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); }
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

/* ---------- dữ liệu ---------- */
let VOC = [], KAN = [];
function prepVocab(a) {
  return a.map((o, i) => {
    const m = o.m.match(/^\[nhóm\s+(I{1,3})\]\s*/i);
    const it = { i, l: o.l, k: o.k, j: o.j, m: m ? o.m.slice(m[0].length) : o.m, g: m ? m[1].toUpperCase() : '', e: o.e, t: o.t };
    it.n = norm(it.k + ' ' + it.j + ' ' + it.m);
    return it;
  });
}
function prepKanji(a) {
  return a.map((o, i) => {
    const it = Object.assign({ i }, o);
    it.n = norm([o.c, o.h, o.m, o.on, o.kun, o.w1, o.r1, o.m1, o.w2, o.r2, o.m2].join(' '));
    return it;
  });
}
const itemsOf = t => t === 'v' ? VOC : KAN;
const deckOf = (t, it) => t === 'v' ? it.l : Math.floor(it.i / 20) + 1;
function dirsFor(t) {
  if (t === 'v') return S.set.vdir === 'jp' ? ['j'] : S.set.vdir === 'vi' ? ['r'] : ['j', 'r'];
  return S.set.kdir === 'k2m' ? ['a'] : S.set.kdir === 'm2k' ? ['b'] : ['a', 'b'];
}
function cardsFor(t, decks) {
  const out = [], dirs = dirsFor(t);
  for (const it of itemsOf(t)) {
    if (decks && !decks.includes(deckOf(t, it))) continue;
    for (const d of dirs) out.push({ id: t + it.i + d, type: t, i: it.i, dir: d });
  }
  return out;
}
const parseCard = id => ({ type: id[0], dir: id[id.length - 1], i: +id.slice(1, -1) });

/* ---------- lịch ôn (giống SM-2 / Anki) ---------- */
function schedule(c, r, now = Date.now()) {
  const n = Object.assign({}, c);
  if (!n.s) { n.s = 1; n.step = 0; n.ez = 2.5; n.iv = 0; n.lp = 0; n.rp = 0; n.rl = 0; }
  n.rp = (n.rp || 0) + 1; n.last = now;
  if (n.s === 1) {
    if (n.rl) {
      if (r <= 2) n.due = now + 10 * MIN;
      else { n.s = 2; n.rl = 0; n.iv = r === 3 ? Math.max(1, n.iv) : Math.max(2, n.iv + 1); n.due = addDays(now, n.iv); }
    } else if (r === 1) { n.step = 0; n.due = now + 1 * MIN; }
    else if (r === 2) { n.due = now + (n.step === 0 ? 6 : 10) * MIN; }
    else if (r === 3) {
      if (n.step === 0) { n.step = 1; n.due = now + 10 * MIN; }
      else { n.s = 2; n.iv = 1; n.due = addDays(now, 1); }
    } else { n.s = 2; n.iv = 4; n.due = addDays(now, 4); }
  } else {
    const b = n.iv;
    if (r === 1) {
      n.lp = (n.lp || 0) + 1; n.ez = Math.max(1.3, n.ez - 0.2);
      n.s = 1; n.rl = 1; n.iv = Math.max(1, Math.round(b * 0.4)); n.due = now + 10 * MIN;
    } else {
      if (r === 2) { n.iv = Math.max(b + 1, Math.round(b * 1.2)); n.ez = Math.max(1.3, n.ez - 0.15); }
      else if (r === 3) { n.iv = Math.max(b + 1, Math.round(b * n.ez)); }
      else { n.iv = Math.max(b + 2, Math.round(b * n.ez * 1.3)); n.ez += 0.15; }
      n.due = addDays(now, n.iv);
    }
  }
  return n;
}
function label(c, r) {
  const now = Date.now(), n = schedule(c, r, now);
  if (n.s === 1) return Math.max(1, Math.round((n.due - now) / MIN)) + ' phút';
  const d = Math.max(1, Math.round((n.due - today()) / DAY));
  if (d < 30) return d + ' ngày';
  if (d < 365) { const mo = d / 30; return (mo < 10 ? mo.toFixed(1).replace('.0', '') : String(Math.round(mo))).replace('.', ',') + ' tháng'; }
  return (d / 365).toFixed(1).replace('.0', '').replace('.', ',') + ' năm';
}

/* ---------- thống kê bộ thẻ ---------- */
function summarize(t, decks) {
  const now = Date.now(), td = today();
  const r = { total: 0, nw: 0, lrn: 0, rev: 0, young: 0, mature: 0 };
  for (const c of cardsFor(t, decks)) {
    const s = S.cards[c.id]; r.total++;
    if (!s || !s.s) r.nw++;
    else if (s.s === 1) { r.young++; if (s.due <= now + 20 * MIN) r.lrn++; }
    else { if (s.iv >= 21) r.mature++; else r.young++; if (s.due <= td) r.rev++; }
  }
  return r;
}
const newDone = t => { const l = S.log[tk()]; return l ? (t === 'v' ? l.nv : l.nk) || 0 : 0; };
const remaining = t => Math.max(0, S.set.newPerDay - newDone(t));
function streak() {
  const has = ts => { const l = S.log[dkey(ts)]; return l && l.r > 0; };
  let t = today(), n = 0;
  if (!has(t)) t = addDays(t, -1);
  while (has(t)) { n++; t = addDays(t, -1); }
  return n;
}
function status(t, i) {
  const ids = dirsFor(t).map(d => S.cards[t + i + d]);
  if (ids.every(s => !s || !s.s)) return ['Chưa học', ''];
  if (ids.every(s => s && s.s === 2 && s.iv >= 21)) return ['Đã thuộc', 'ok'];
  return ['Đang học', 'lrn'];
}

/* ---------- hàng đợi ---------- */
function newOrder(cards) {
  if (S.set.shuffle) return shuffle(cards);
  if (dirsFor(cards.length ? cards[0].type : 'v').length < 2) return cards;
  const out = [];
  for (let k = 0; k < cards.length; k += 12) {
    out.push(...cards.slice(k, k + 12).sort((a, b) => a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : a.i - b.i));
  }
  return out;
}
function buildQueue(t, decks, mode) {
  const cards = cardsFor(t, decks);
  if (mode === 'cram') return shuffle(cards.map(c => c.id));
  const now = Date.now(), td = today();
  const lrn = [], rev = [], nw = [];
  for (const c of cards) {
    const s = S.cards[c.id];
    if (!s || !s.s) nw.push(c);
    else if (s.s === 1) { if (s.due <= now + 20 * MIN) lrn.push(c); }
    else if (s.due <= td) rev.push(c);
  }
  lrn.sort((a, b) => S.cards[a.id].due - S.cards[b.id].due);
  const lim = mode === 'more' ? 10 : remaining(t);
  const fresh = newOrder(nw.slice(0, lim));
  if (mode === 'more') return fresh.map(c => c.id);
  return [...lrn, ...shuffle(rev), ...fresh].map(c => c.id);
}

/* ---------- trạng thái giao diện ---------- */
const V = { tab: S.set.tab || 'v', sel: { v: new Set(), k: new Set() }, modal: null, q: '', sf: 'all', lim: 60, ready: false, err: false };
let sess = null;

/* ---------- phát âm ---------- */
function speak(text) {
  if (!SPEAK_OK || !text) return;
  try {
    const t = String(text).replace(/\[[^\]]*\]/g, '').replace(/[～~]/g, '').trim();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'ja-JP'; u.rate = 0.9;
    const v = speechSynthesis.getVoices().find(v => /^ja/i.test(v.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) {}
}
function currentSpeakText() {
  if (!sess || sess.done) return '';
  const c = parseCard(sess.queue[0]), it = itemsOf(c.type)[c.i];
  return c.type === 'v' ? it.k : it.r1;
}
function autoSpeak() {
  if (!S.set.speak || !sess || sess.done) return;
  const c = parseCard(sess.queue[0]);
  if (c.type === 'v' && c.dir === 'j') speak(itemsOf('v')[c.i].k);
}
const spk = t => SPEAK_OK ? `<button class="spk" data-act="speak" data-t="${esc(t)}" aria-label="Nghe phát âm">${ic('speaker')}</button>` : '';

/* =========================================================
   MÀN HÌNH CHÍNH
   ========================================================= */
function topbar() {
  const tabs = [['v', 'Từ vựng'], ['k', 'Kanji'], ['s', 'Tra cứu']];
  return `<header class="top"><div class="wrap">
    <div class="brand"><span class="mark" aria-hidden="true">あ</span><span class="bt">Ôn Nihongo<small>SỐ 01 · MINNA × KANJI N5</small></span></div>
    <nav class="tabs" role="tablist" aria-label="Phần học">${tabs.map(([k, n], i) => `<button class="tab" role="tab" data-act="tab" data-v="${k}" aria-selected="${V.tab === k}"><span class="n">0${i + 1}</span>${n}</button>`).join('')}</nav>
    <button class="icon-btn" data-act="settings" aria-label="Cài đặt">${ic('sliders')}</button>
  </div></header>`;
}

/* minh họa gốc vẽ bằng SVG: đồng cỏ mùa hè, bầu trời sao có sao chổi, hoa anh đào, thành phố đêm */
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function scene(kind, W, H, id) {
  const R = rng(kind.length * 977 + W), k = Math.min(W, H) / 600, f1 = n => n.toFixed(1);
  const grad = (n, stops) => `<linearGradient id="${id}${n}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const filt = `<filter id="${id}p" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".016" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${Math.round(W / 38)}"/><feGaussianBlur stdDeviation=".7"/></filter>`;
  const hill = (y, a, fq, ph, col, op = 1) => {
    const y1 = x => y + a * Math.sin(x / W * 6.283 * fq + ph);
    let d = `M-40 ${f1(H + 40)} L-40 ${f1(y1(-40))}`;
    for (let x = -40; x <= W + 40; x += W / 36) d += ` L${f1(x)} ${f1(y1(x))}`;
    return `<path d="${d} L${W + 40} ${f1(H + 40)}Z" fill="${col}" opacity="${op}"/>`;
  };
  const shape = '<ellipse cx="0" cy="0" rx="120" ry="42"/><circle cx="-44" cy="-26" r="44"/><circle cx="22" cy="-42" r="58"/><circle cx="86" cy="-16" r="40"/>';
  const cloud = (x, y, s, o, sh) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(s * k)})" opacity="${o}"><g fill="${sh}" transform="translate(0 12)">${shape}</g><g fill="#fff">${shape}</g></g>`;
  const tree = (x, y, r, col) => `<g transform="translate(${f1(x)} ${f1(y)})"><rect x="-2" y="0" width="4" height="${f1(r * 0.9)}" fill="#3a5a35"/><circle cx="0" cy="${f1(-r * 0.2)}" r="${f1(r)}" fill="${col}"/><circle cx="${f1(-r * 0.3)}" cy="${f1(-r * 0.5)}" r="${f1(r * 0.55)}" fill="#fff" opacity=".13"/></g>`;
  const stars = (n, maxY) => Array.from({ length: n }, () => `<circle cx="${f1(R() * W)}" cy="${f1(R() * H * maxY)}" r="${f1((0.5 + R() * 1.2) * Math.max(k, 0.8))}" fill="#fff" opacity="${f1(0.4 + R() * 0.6)}"/>`).join('');
  let defs = filt, body = '';
  if (kind === 'meadow') {
    defs += grad('s', [[0, '#3F86C6'], [0.55, '#8FBFE3'], [1, '#DCECEF']]);
    body = `<rect width="${W}" height="${H}" fill="url(#${id}s)"/>
      <g filter="url(#${id}p)">${cloud(W * 0.22, H * 0.22, 1.1, 0.95, '#C5D9E8')}${cloud(W * 0.78, H * 0.16, 0.8, 0.9, '#C5D9E8')}${cloud(W * 0.55, H * 0.37, 1.35, 0.92, '#C5D9E8')}${cloud(W * 0.06, H * 0.52, 0.7, 0.85, '#C5D9E8')}</g>
      <g filter="url(#${id}p)">${hill(H * 0.62, H * 0.03, 1.3, 0, '#9CC47A')}${hill(H * 0.72, H * 0.03, 1.8, 2, '#6AA85C')}${tree(W * 0.13, H * 0.67, 22 * k, '#4d8a47')}${tree(W * 0.2, H * 0.685, 16 * k, '#4d8a47')}${tree(W * 0.86, H * 0.65, 20 * k, '#4d8a47')}${hill(H * 0.85, H * 0.025, 1.1, 4, '#3F8040')}
      <path d="M${f1(W * 0.49)} ${f1(H + 10)}C${f1(W * 0.55)} ${f1(H * 0.93)} ${f1(W * 0.44)} ${f1(H * 0.87)} ${f1(W * 0.57)} ${f1(H * 0.8)}S${f1(W * 0.62)} ${f1(H * 0.74)} ${f1(W * 0.66)} ${f1(H * 0.71)}L${f1(W * 0.68)} ${f1(H * 0.72)}S${f1(W * 0.64)} ${f1(H * 0.76)} ${f1(W * 0.6)} ${f1(H * 0.82)}S${f1(W * 0.6)} ${f1(H * 0.92)} ${f1(W * 0.63)} ${f1(H + 10)}Z" fill="#EFE6C8" opacity=".95"/>
      ${tree(W * 0.1, H * 0.9, 30 * k, '#2f6a33')}${tree(W * 0.92, H * 0.92, 34 * k, '#2f6a33')}</g>`;
  } else if (kind === 'comet') {
    defs += grad('s', [[0, '#151850'], [0.45, '#4A49A2'], [0.76, '#D77F9E'], [1, '#FFD3A0']]) +
      `<linearGradient id="${id}t" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#cfe3ff" stop-opacity=".55"/><stop offset="1" stop-color="#fff"/></linearGradient>
       <radialGradient id="${id}g"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#bcd6ff" stop-opacity="0"/></radialGradient>`;
    const hx = W * 0.74, hy = H * 0.2, len = Math.max(W, H) * 0.62;
    const comet = (x, y, s, o) => `<g transform="rotate(26 ${f1(x)} ${f1(y)})" opacity="${o}"><path d="M${f1(x)} ${f1(y)}L${f1(x - len * s)} ${f1(y - 14 * k * s)}L${f1(x - len * s)} ${f1(y + 14 * k * s)}Z" fill="url(#${id}t)"/><path d="M${f1(x)} ${f1(y)}L${f1(x - len * s * 0.8)} ${f1(y - 5 * k * s)}L${f1(x - len * s * 0.8)} ${f1(y + 5 * k * s)}Z" fill="url(#${id}t)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(34 * k * s)}" fill="url(#${id}g)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(7 * k * s)}" fill="#fff"/></g>`;
    body = `<rect width="${W}" height="${H}" fill="url(#${id}s)"/>${stars(110, 0.62)}${comet(hx, hy, 1, 1)}${comet(W * 0.36, H * 0.34, 0.45, 0.8)}
      <g filter="url(#${id}p)">${hill(H * 0.7, H * 0.045, 1.1, 1, '#262C70')}${hill(H * 0.79, H * 0.035, 1.9, 3, '#1B2058')}${hill(H * 0.89, H * 0.025, 1.4, 5, '#12163F')}</g>
      ${Array.from({ length: Math.round(38 * Math.max(W / 600, 1)) }, () => { const x = R() * W, y = H * (0.8 + R() * 0.12); return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1((0.9 + R() * 0.9) * Math.max(k, 0.8))}" fill="#FFD97A" opacity="${f1(0.6 + R() * 0.4)}"/>`; }).join('')}`;
  } else if (kind === 'sakura') {
    defs += grad('s', [[0, '#BDD8F0'], [0.6, '#F7DDE6'], [1, '#FFF4E6']]);
    const pts = [[0.97, 0.07], [0.88, 0.1], [0.78, 0.12], [0.68, 0.15], [0.58, 0.2], [0.48, 0.25], [0.38, 0.28], [0.28, 0.3]];
    const cols = ['#F7B6CB', '#F4A0BA', '#FFD9E4', '#F9C5D6'];
    const blossom = pts.map(([px, py]) => Array.from({ length: 7 }, () => `<circle cx="${f1(px * W + (R() - 0.5) * 70 * k)}" cy="${f1(py * H + (R() - 0.5) * 60 * k)}" r="${f1((9 + R() * 9) * k)}" fill="${cols[Math.floor(R() * 4)]}"/>`).join('')).join('');
    const petals = Array.from({ length: 46 }, () => `<ellipse cx="${f1(R() * W)}" cy="${f1(R() * H * 0.9)}" rx="${f1(5 * k)}" ry="${f1(3 * k)}" fill="#F9B7CB" opacity="${f1(0.5 + R() * 0.5)}" transform="rotate(${Math.round(R() * 180)} ${f1(R() * W)} ${f1(R() * H)})"/>`).join('');
    body = `<rect width="${W}" height="${H}" fill="url(#${id}s)"/><circle cx="${f1(W * 0.32)}" cy="${f1(H * 0.4)}" r="${f1(110 * k)}" fill="#fff" opacity=".55"/>
      <g filter="url(#${id}p)">${hill(H * 0.7, H * 0.025, 1.2, 0, '#BFD8B4')}${hill(H * 0.8, H * 0.025, 1.7, 2, '#93BE8A')}${hill(H * 0.9, H * 0.02, 1.1, 4, '#6FA36A')}</g>
      <path d="M${W + 10} ${f1(H * 0.04)}C${f1(W * 0.84)} ${f1(H * 0.12)} ${f1(W * 0.72)} ${f1(H * 0.1)} ${f1(W * 0.56)} ${f1(H * 0.22)}S${f1(W * 0.4)} ${f1(H * 0.3)} ${f1(W * 0.26)} ${f1(H * 0.3)}" fill="none" stroke="#5b3a3a" stroke-width="${f1(8 * k)}" stroke-linecap="round"/>
      <g filter="url(#${id}p)">${blossom}</g>${petals}`;
  } else {
    defs += grad('s', [[0, '#0B1033'], [0.6, '#27306E'], [1, '#6B6FB5']]);
    const b = (col, hMin, hMax, wMin, wMax, win) => { let x = -10, out = ''; while (x < W + 10) { const w = (wMin + R() * (wMax - wMin)) * k, h = H * (hMin + R() * (hMax - hMin)); out += `<rect x="${f1(x)}" y="${f1(H - h)}" width="${f1(w)}" height="${f1(h)}" fill="${col}"/>`; if (win) for (let wy = H - h + 10 * k; wy < H - 8 * k; wy += 13 * k) for (let wx = x + 5 * k; wx < x + w - 6 * k; wx += 11 * k) if (R() > 0.55) out += `<rect x="${f1(wx)}" y="${f1(wy)}" width="${f1(5 * k)}" height="${f1(7 * k)}" fill="#FFD97A" opacity="${f1(0.55 + R() * 0.45)}"/>`; x += w + 2 * k; } return out; };
    body = `<rect width="${W}" height="${H}" fill="url(#${id}s)"/>${stars(70, 0.5)}
      <circle cx="${f1(W * 0.78)}" cy="${f1(H * 0.24)}" r="${f1(96 * k)}" fill="#FFF6D8" opacity=".14"/><circle cx="${f1(W * 0.78)}" cy="${f1(H * 0.24)}" r="${f1(66 * k)}" fill="#FFF6D8" opacity=".2"/><circle cx="${f1(W * 0.78)}" cy="${f1(H * 0.24)}" r="${f1(44 * k)}" fill="#FFF6D8"/>
      ${b('#1A2050', 0.14, 0.34, 26, 60, false)}${b('#0E1230', 0.1, 0.3, 30, 70, true)}
      <rect x="${f1(W * 0.3)}" y="${f1(H * 0.38)}" width="${f1(8 * k)}" height="${f1(H * 0.62)}" fill="#0E1230"/><circle cx="${f1(W * 0.3 + 4 * k)}" cy="${f1(H * 0.38)}" r="${f1(4 * k)}" fill="#ff5a4f"/>`;
  }
  return `<svg class="art" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
}
const photo = (kind, W, H, id, cls = '') => `<div class="photo ${cls}">${scene(kind, W, H, id)}</div>`;

function deckList(t) {
  if (t === 'v') {
    return Array.from({ length: 25 }, (_, k) => {
      const d = k + 1, n = VOC.filter(x => x.l === d).length;
      return { d, name: 'Bài ' + d, sub: n + ' từ · 第' + d + '課' };
    });
  }
  return Array.from({ length: 4 }, (_, k) => {
    const d = k + 1, lo = k * 20, items = KAN.slice(lo, lo + 20);
    return { d, name: 'Chữ ' + (lo + 1) + '–' + (lo + items.length), sub: items.length + ' chữ', glyphs: items.map(x => x.c).join('') };
  });
}

function homeView(t) {
  const all = summarize(t, null), rem = remaining(t), isV = t === 'v';
  const nToday = Math.min(all.nw, rem), dueN = all.lrn + all.rev, total = nToday + dueN;
  const L = S.log[tk()], doneToday = L ? L.r : 0;
  const days = Array.from({ length: 14 }, (_, k) => { const ts = addDays(today(), k - 13); const l = S.log[dkey(ts)]; return { n: l ? l.r : 0, d: new Date(ts).getDate(), now: k === 13 }; });
  const mx = Math.max(10, ...days.map(x => x.n));
  const learned = all.total - all.nw;

  let cta;
  if (total > 0) cta = `<button class="btn primary" data-act="go" data-mode="due">${ic('play')}Bắt đầu học</button><button class="btn ghost" data-act="go" data-mode="cram">Ôn nhanh</button>`;
  else if (all.nw > 0) cta = `<button class="btn primary" data-act="go" data-mode="more">Học thêm 10 thẻ</button><button class="btn ghost" data-act="go" data-mode="cram">Ôn nhanh</button>`;
  else cta = `<button class="btn primary" data-act="go" data-mode="cram">Ôn nhanh toàn bộ</button>`;
  const sentence = total > 0 ? `còn ${rem} thẻ mới<br>trong hạn mức` : all.nw > 0 ? 'đã đủ hạn mức<br>thẻ mới hôm nay' : 'đã học hết<br>phần này';

  const rows = deckList(t).map(dk => {
    const s = summarize(t, [dk.d]), due = s.lrn + s.rev, sel = V.sel[t].has(dk.d);
    return `<li data-sel="${sel}">
      <button class="deck-open" data-act="deck" data-d="${dk.d}" aria-label="Học ${esc(dk.name)}"></button>
      <button class="chk" data-act="tog" data-d="${dk.d}" aria-pressed="${sel}" aria-label="Chọn ${esc(dk.name)}">${ic('check')}</button>
      <span class="no">${String(dk.d).padStart(2, '0')}</span>
      <span class="nm"><b>${esc(dk.name)}</b><small>${esc(dk.sub)}</small>${dk.glyphs ? `<span class="gl" aria-hidden="true">${esc(dk.glyphs)}</span>` : ''}</span>
      <span class="lead" aria-hidden="true"></span>
      <span class="pbar" role="img" aria-label="${s.mature} thuộc, ${s.young} đang học, ${s.nw} chưa học"><i class="m" style="width:${s.mature / s.total * 100}%"></i><i class="y" style="width:${s.young / s.total * 100}%"></i></span>
      <span class="ct">${due ? `<em>${due} đến hạn</em>` : ''}<span>${s.nw} chưa học</span></span>
    </li>`;
  }).join('');

  const lines = isV
    ? [['ミンナの日本語 初級I', 'Bài 1–25 · 1.052 từ vựng'], ['例文', 'Mỗi từ kèm một câu ví dụ'], ['復習', 'Lặp lại ngắt quãng kiểu Anki']]
    : [['漢字 N5', '80 chữ · âm On, âm Kun, Hán Việt'], ['例語', 'Hai từ ví dụ cho mỗi chữ'], ['復習', 'Lặp lại ngắt quãng kiểu Anki']];

  return `<section class="spread">
    <aside class="cover" aria-label="Hôm nay">
      ${scene(isV ? 'meadow' : 'comet', 600, 760, 'cv')}
      <div class="cov">
        <div class="cov-top"><span>NO.1 · ÔN NIHONGO</span><span class="jp">${isV ? '初級 I' : 'N5'}</span></div>
        <div class="cov-title"><h1>Ôn<br>Nihongo</h1><p>復習 ・ ${isV ? 'Từ vựng Minna no Nihongo' : 'Kanji N5'}</p></div>
        <ul class="cov-lines">${lines.map(l => `<li><b>${l[0]}</b>${l[1]}</li>`).join('')}</ul>
        <div class="today">
          <div class="eyebrow">Hôm nay</div>
          <div class="tnum"><b>${total}</b><span>thẻ cần học<br>${sentence}</span></div>
          <div class="qc"><span class="pill n">Mới ${nToday}</span><span class="pill l">Đang học ${all.lrn}</span><span class="pill r">Ôn lại ${all.rev}</span></div>
          <div class="cta">${cta}</div>
        </div>
      </div>
    </aside>
    <section class="page">
      <div class="folio"><span>02</span><span>Số 01 · ${isV ? 'Minna no Nihongo' : 'Kanji N5'}</span></div>
      <div class="bignum pg" aria-hidden="true">0${isV ? 1 : 2}</div>
      <h2 class="ph">Mục lục</h2>
      <p class="lede">Chạm vào một dòng để học bộ đó. Tích ô vuông để gộp nhiều bộ thành một buổi.</p>
      <div class="strip">
        <div class="stat"><b>${ic('flame')}${streak()}</b><span>ngày liên tiếp</span></div>
        <div class="stat"><b>${doneToday}</b><span>lượt ôn hôm nay</span></div>
        <div class="stat"><b>${learned}</b><span>/ ${all.total} thẻ đã học</span></div>
      </div>
      <figure class="fig">
        <div class="bars">${days.map(x => `<div class="col${x.now ? ' now' : ''}" title="Ngày ${x.d}: ${x.n} lượt ôn"><span>${x.n || ''}</span><i style="height:${Math.round(x.n / mx * 70)}%"></i></div>`).join('')}</div>
        <div class="days">${days.map(x => `<span>${x.d}</span>`).join('')}</div>
        <figcaption><span>Hình 1 · 14 ngày gần đây</span><span>cao nhất ${mx} lượt</span></figcaption>
      </figure>
      <figure class="fig">${photo(isV ? 'sakura' : 'night', 1200, 400, 'bn')}<figcaption><span>Hình 2 · Minh họa gốc, vẽ theo không khí phim hoạt hình Nhật</span></figcaption></figure>
      <ol class="toc">${rows}</ol>
      <div class="legend"><span><i style="background:var(--good)"></i>Đã thuộc</span><span><i style="background:var(--iris)"></i>Đang học</span><span><i style="background:var(--line)"></i>Chưa học</span></div>
      <i class="slash" aria-hidden="true"></i>
    </section>
  </section>`;
}

function selBar() {
  const t = V.tab; if (t === 's') return '';
  const n = V.sel[t].size; if (!n) return '';
  return `<div class="selbar" role="region" aria-label="Bộ đã chọn"><span>${n} ${t === 'v' ? 'bài' : 'nhóm'}</span><button class="btn ghost sm" data-act="clear">Bỏ chọn</button><button class="btn primary sm" data-act="deck-sel">Học các bộ đã chọn</button></div>`;
}

/* ---------- tra cứu ---------- */
function matches() {
  const q = norm(V.q.trim()), out = [];
  if (V.sf !== 'k') for (const it of VOC) if (!q || it.n.includes(q)) out.push(['v', it]);
  if (V.sf !== 'v') for (const it of KAN) if (!q || it.n.includes(q)) out.push(['k', it]);
  return out;
}
function resultsHTML() {
  const all = matches(), list = all.slice(0, V.lim);
  if (!all.length) return '<div class="empty">Không tìm thấy kết quả nào. Thử gõ có dấu hoặc không dấu, hoặc bằng kana.</div>';
  const rows = list.map(([t, it]) => {
    const [st, cls] = status(t, it.i);
    if (t === 'v') return `<button class="row" data-act="detail" data-t="v" data-i="${it.i}">
      <div class="l1">${esc(it.k)}${it.j ? `<small>${esc(it.j)}</small>` : ''}</div>
      <div class="m">${esc(it.m)}${it.g ? `<small>Động từ nhóm ${it.g}</small>` : ''}</div>
      <div class="r"><span class="chip ${cls}">${st}</span><span class="chip">Bài ${it.l}</span></div></button>`;
    return `<button class="row" data-act="detail" data-t="k" data-i="${it.i}">
      <div class="g">${esc(it.c)}</div>
      <div class="m">${esc(it.h)} · ${esc(it.m)}<small>${esc(it.on || '')}${it.on && it.kun ? ' / ' : ''}${esc(it.kun || '')}</small></div>
      <div class="r"><span class="chip ${cls}">${st}</span><span class="chip grp">Kanji</span></div></button>`;
  }).join('');
  return `<div class="filters" style="margin-top:0"><span class="count">${all.length} kết quả</span></div><div class="rows">${rows}</div>${all.length > list.length ? '<button class="btn ghost more" data-act="more">Xem thêm</button>' : ''}`;
}
function searchView() {
  const f = [['all', 'Tất cả'], ['v', 'Từ vựng'], ['k', 'Kanji']];
  return `<section class="sv">
    <div class="folio"><span>03</span><span>Số 01 · Tra cứu</span></div>
    <h2 class="ph" style="margin-bottom:0">Tra cứu</h2>
    ${photo('sakura', 1200, 300, 'sb', 'wide')}
    <div class="search">${ic('search')}<input id="q" type="search" placeholder="gõ tiếng Nhật hoặc nghĩa tiếng Việt" value="${esc(V.q)}" autocomplete="off" aria-label="Tìm kiếm"></div>
    <div class="filters">${f.map(([k, n]) => `<button class="fbtn" data-act="sf" data-v="${k}" aria-pressed="${V.sf === k}">${n}</button>`).join('')}</div>
    <div id="results">${resultsHTML()}</div>
    <i class="slash" style="right:-8px;bottom:60px" aria-hidden="true"></i>
  </section>`;
}

function renderHome() {
  const y = window.scrollY;
  $('#app').innerHTML = topbar() + `<main class="wrap main">${V.tab === 's' ? searchView() : homeView(V.tab)}</main>` + selBar();
  window.scrollTo(0, y);
}

/* =========================================================
   MÀN HÌNH HỌC
   ========================================================= */
function vocabCard(dir, it) {
  const stamp = `<span class="stamp">第${it.l}課</span>`;
  const grp = it.g ? `<span class="chip grp">Động từ nhóm ${it.g}</span>` : '';
  const word = `<div class="word"><div class="jp-main">${esc(it.k)}</div>${it.j ? `<div class="jp-sub">${esc(it.j)}</div>` : ''}${spk(it.k)}</div>`;
  const mean = `<div class="mean${dir === 'r' ? '' : ''}">${esc(it.m)}</div>${grp}`;
  const ex = it.e ? `<div class="ex"><div class="ex-jp"><span>${esc(it.e)}</span>${spk(it.e)}</div><div class="ex-vi">${esc(it.t)}</div></div>` : '';
  const tag = dir === 'j' ? 'Từ vựng · Nhật → Việt' : 'Từ vựng · Việt → Nhật';
  const front = dir === 'j' ? word : `<div class="mean-big">${esc(it.m)}</div>${grp}`;
  const back = dir === 'j' ? mean + ex : word + ex;
  return { stamp, tag, front, back };
}
const chipsOf = (s, cls) => s ? s.split('、').map(x => `<span class="rd ${cls}">${esc(x.trim())}</span>`).join('') : '<span class="muted">không có</span>';
function kanjiCard(dir, it) {
  const stamp = `<span class="stamp">${it.s} nét</span>`;
  const glyph = `<div class="tian"><span class="kg">${esc(it.c)}</span></div>`;
  const hv = `<div class="hv">${esc(it.h)}</div><div class="kmean">${esc(it.m)}</div>`;
  const reads = `<div class="reads"><div><h4>Âm On</h4>${chipsOf(it.on, 'on')}</div><div><h4>Âm Kun</h4>${chipsOf(it.kun, 'kun')}</div></div>`;
  const exs = [[it.w1, it.r1, it.m1], [it.w2, it.r2, it.m2]].filter(x => x[0]).map(x => `<li><span class="w">${esc(x[0])}</span><span class="r">${esc(x[1])}</span><span class="m">${esc(x[2])}</span>${spk(x[1] || x[0])}</li>`).join('');
  const list = exs ? `<ul class="kex">${exs}</ul>` : '';
  if (dir === 'a') return { stamp, tag: 'Kanji · Chữ → Nghĩa', front: glyph, back: hv + reads + list };
  return { stamp, tag: 'Kanji · Nghĩa → Chữ', front: `<div class="hv">${esc(it.h)}</div><div class="kmean">${esc(it.m)}</div><div class="hint">Viết hoặc nhớ lại chữ Kanji này</div>`, back: glyph + reads + list };
}

function qcounts() {
  const o = { n: 0, l: 0, r: 0 };
  for (const id of sess.queue) { const s = S.cards[id]; if (!s || !s.s) o.n++; else if (s.s === 1) o.l++; else o.r++; }
  return o;
}

function renderStudy() {
  if (sess.done) { $('#app').innerHTML = doneView(); return; }
  const id = sess.queue[0], c = parseCard(id), it = itemsOf(c.type)[c.i];
  const parts = c.type === 'v' ? vocabCard(c.dir, it) : kanjiCard(c.dir, it);
  const st = S.cards[id] || { s: 0 };
  const cram = sess.mode === 'cram';
  const pct = Math.round((sess.total - sess.queue.length) / sess.total * 100);
  let counts;
  if (cram) counts = `<div class="s-counts"><b class="c-rev">${sess.queue.length}</b></div>`;
  else {
    const q = qcounts(), cur = !st.s ? 'n' : st.s === 1 ? 'l' : 'r';
    counts = `<div class="s-counts" aria-label="Còn lại"><b class="c-new${cur === 'n' ? ' cur' : ''}" title="Thẻ mới">${q.n}</b><b class="c-lrn${cur === 'l' ? ' cur' : ''}" title="Đang học">${q.l}</b><b class="c-rev${cur === 'r' ? ' cur' : ''}" title="Ôn lại">${q.r}</b></div>`;
  }
  const idx = Math.min(sess.total, sess.total - sess.queue.length + 1);
  const card = `<article class="card${sess.fresh ? ' enter' : ''}${sess.shown ? ' shown' : ''}" ${sess.shown ? '' : 'data-act="reveal"'}>
    <div class="edge" aria-hidden="true">${parts.tag}</div>
    <div class="bignum" aria-hidden="true">${String(idx).padStart(2, '0')}</div>
    <div class="card-top">${parts.stamp}<span class="tag">Thẻ ${idx} / ${sess.total}</span></div>
    <div class="front">${parts.front}</div>
    ${sess.shown ? `<hr class="split"><div class="back reveal">${parts.back}</div>` : ''}
  </article>`;
  let foot;
  if (!sess.shown) foot = `<button class="show" data-act="reveal">Hiện đáp án <kbd>Space</kbd></button>`;
  else if (cram) foot = `<div class="rate two"><button class="rb r1" data-act="rate" data-r="1">Chưa thuộc<kbd>1</kbd></button><button class="rb r3" data-act="rate" data-r="3">Đã thuộc<kbd>Space</kbd></button></div>`;
  else {
    const names = ['', 'Lại', 'Khó', 'Tốt', 'Dễ'];
    foot = `<div class="rate">${[1, 2, 3, 4].map(r => `<button class="rb r${r}" data-act="rate" data-r="${r}">${names[r]}<small>${label(st, r)}</small><kbd>${r}</kbd></button>`).join('')}</div>`;
  }
  $('#app').innerHTML = `<div class="study">
    <div class="s-top">
      <button class="icon-btn" data-act="exit" aria-label="Thoát (Esc)">${ic('x')}</button>
      <div class="s-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
      ${counts}
      <button class="icon-btn" data-act="undo" ${sess.undo ? '' : 'disabled'} aria-label="Hoàn tác (Z)">${ic('undo')}</button>
    </div>
    <div class="s-main">${card}</div>
    <div class="s-foot">${foot}</div>
  </div>`;
  sess.fresh = false;
}

function doneView() {
  const st = sess.stats, tot = st[1] + st[2] + st[3] + st[4];
  const acc = tot ? Math.round((st[3] + st[4]) / tot * 100) : 0;
  const mins = Math.max(1, Math.round((Date.now() - sess.t0) / MIN));
  const more = sess.mode !== 'cram' && summarize(sess.type, sess.decks).nw > 0;
  const petals = Array.from({ length: 16 }, () => `<span class="petal" style="left:${rnd(100)}%;animation-duration:${(7 + Math.random() * 6).toFixed(1)}s;animation-delay:${(-Math.random() * 10).toFixed(1)}s;--dx:${rnd(160) - 80}px;transform:scale(${(0.7 + Math.random() * 0.8).toFixed(2)})"></span>`).join('');
  const brk = sess.mode === 'cram' ? '' : `<div class="brk">${[1, 2, 3, 4].map(r => `<div class="r${r}" style="--c:var(--${['', 'again', 'hard', 'good', 'easy'][r]})">${st[r]}<small>${['', 'Lại', 'Khó', 'Tốt', 'Dễ'][r]}</small></div>`).join('')}</div>`;
  return `<div class="petals" aria-hidden="true">${petals}</div>
  <div class="wrap done"><div class="panel">
    ${photo('comet', 900, 300, 'dn', 'wide')}
    <div class="eyebrow" style="margin-top:18px">Hoàn thành</div>
    <h1 class="jp">お疲れ様！</h1>
    <p>Bạn đã xong phiên học này.</p>
    <div class="sum">
      <div class="tile"><b style="justify-content:center">${tot}</b><span>lượt ôn</span></div>
      <div class="tile"><b style="justify-content:center">${mins}</b><span>phút</span></div>
      <div class="tile"><b style="justify-content:center">${sess.mode === 'cram' ? '–' : acc + '%'}</b><span>nhớ tốt</span></div>
    </div>
    ${brk}
    <div class="stack">${more ? '<button class="btn soft" data-act="more-new">Học thêm 10 thẻ mới</button>' : ''}<button class="btn primary" data-act="exit">Về trang chủ</button></div>
  </div></div>`;
}

function startSession(type, decks, mode) {
  const queue = buildQueue(type, decks, mode);
  if (!queue.length) { toast('Không còn thẻ nào để học ở bộ này'); return; }
  sess = { type, decks, mode, queue, total: queue.length, shown: false, fresh: true, done: false, undo: null, stats: { 1: 0, 2: 0, 3: 0, 4: 0 }, t0: Date.now() };
  V.modal = null;
  renderAll(); window.scrollTo(0, 0); autoSpeak();
}
function reveal() { if (!sess || sess.done || sess.shown) return; sess.shown = true; renderAll(); }
function rate(r) {
  if (!sess || !sess.shown || sess.done) return;
  const id = sess.queue[0], now = Date.now(), lk = tk();
  sess.undo = { id, prev: S.cards[id] ? JSON.parse(JSON.stringify(S.cards[id])) : null, queue: sess.queue.slice(), logPrev: S.log[lk] ? Object.assign({}, S.log[lk]) : null, lk, stats: Object.assign({}, sess.stats) };
  sess.queue.shift(); sess.stats[r]++;
  if (sess.mode === 'cram') {
    if (r === 1) sess.queue.splice(Math.min(sess.queue.length, 4), 0, id);
  } else {
    const cur = S.cards[id] || { s: 0 }, isNew = !cur.s;
    const nxt = schedule(cur, r, now);
    S.cards[id] = nxt;
    const L = S.log[lk] || (S.log[lk] = { nv: 0, nk: 0, r: 0 });
    L.r++; if (isNew) { if (id[0] === 'v') L.nv++; else L.nk++; }
    if (nxt.s === 1 && !(sess.queue.length === 0 && r >= 3)) sess.queue.splice(Math.min(sess.queue.length, r === 1 ? 3 : r === 2 ? 5 : 9), 0, id);
  }
  save();
  sess.shown = false; sess.fresh = true;
  if (!sess.queue.length) sess.done = true;
  renderAll(); if (!sess.done) autoSpeak();
}
function undo() {
  const u = sess && sess.undo; if (!u) return;
  if (sess.mode !== 'cram') {
    if (u.prev) S.cards[u.id] = u.prev; else delete S.cards[u.id];
    if (u.logPrev) S.log[u.lk] = u.logPrev; else delete S.log[u.lk];
  }
  sess.queue = u.queue; sess.stats = u.stats; sess.undo = null; sess.done = false; sess.shown = false; sess.fresh = true;
  save(); renderAll();
}
function exitStudy() { flush(); sess = null; renderAll(); window.scrollTo(0, 0); }

/* =========================================================
   HỘP THOẠI
   ========================================================= */
function deckModal(m) {
  const s = summarize(m.type, m.decks), rem = remaining(m.type);
  const todayN = s.lrn + s.rev + Math.min(s.nw, rem);
  return `<div class="sheet" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="mt">
    <div class="sh-h"><div><h2 id="mt">${esc(m.name)}</h2><p>${s.total} thẻ trong bộ này</p></div><button class="icon-btn" data-act="closem" aria-label="Đóng">${ic('x')}</button></div>
    <div class="nums"><div style="--c:var(--easy)"><b>${s.nw}</b><span>Chưa học</span></div><div style="--c:var(--again)"><b>${s.lrn}</b><span>Đang học</span></div><div style="--c:var(--good)"><b>${s.rev}</b><span>Đến hạn</span></div></div>
    <div class="stack">
      <button class="btn primary" data-act="go" data-mode="due" ${todayN ? '' : 'disabled'}>${ic('play')}Học ngay · ${todayN} thẻ</button>
      <button class="btn soft" data-act="go" data-mode="more" ${s.nw ? '' : 'disabled'}>Học thêm 10 thẻ mới</button>
      <button class="btn ghost" data-act="go" data-mode="cram">Ôn nhanh cả bộ</button>
    </div>
    <p class="note">${todayN ? `Hôm nay còn ${rem} thẻ mới trong hạn mức.` : 'Bộ này không còn thẻ đến hạn hôm nay.'} Ôn nhanh xáo trộn toàn bộ thẻ và không thay đổi lịch ôn.</p>
  </div>`;
}
function detailModal(m) {
  const it = itemsOf(m.type)[m.i];
  let body;
  if (m.type === 'v') {
    body = `<div class="back" style="gap:12px"><div class="word"><div class="jp-main" style="font-size:44px">${esc(it.k)}</div>${it.j ? `<div class="jp-sub">${esc(it.j)}</div>` : ''}${spk(it.k)}</div>
      <div class="mean">${esc(it.m)}</div>${it.g ? `<span class="chip grp">Động từ nhóm ${it.g}</span>` : ''}
      ${it.e ? `<div class="ex"><div class="ex-jp"><span>${esc(it.e)}</span>${spk(it.e)}</div><div class="ex-vi">${esc(it.t)}</div></div>` : ''}
      <span class="stamp">第${it.l}課</span></div>`;
  } else {
    const p = kanjiCard('a', it);
    body = `<div class="back" style="gap:12px"><div class="tian sm"><span class="kg">${esc(it.c)}</span></div><div class="hv">${esc(it.h)}</div><div class="kmean">${esc(it.m)}</div><span class="chip">${it.s} nét</span>${p.back.slice(p.back.indexOf('<div class="reads">'))}</div>`;
  }
  return `<div class="sheet wide" tabindex="-1" role="dialog" aria-modal="true" aria-label="Chi tiết">
    <div class="sh-h"><div><h2>${m.type === 'v' ? 'Từ vựng' : 'Kanji'}</h2></div><button class="icon-btn" data-act="closem" aria-label="Đóng">${ic('x')}</button></div>${body}</div>`;
}
function seg(k, opts) { return `<div class="seg" role="group">${opts.map(([v, n]) => `<button data-act="set" data-k="${k}" data-v="${v}" aria-pressed="${S.set[k] === v}">${n}</button>`).join('')}</div>`; }
function sw(k, name, desc) { return `<div class="set-row"><div><b>${name}</b><small>${desc}</small></div><button class="sw" role="switch" aria-checked="${!!S.set[k]}" data-act="swt" data-k="${k}" aria-label="${name}"></button></div>`; }
function settingsModal(m) {
  let panel = '';
  if (m.panel === 'export') panel = `<textarea id="bk" readonly aria-label="Mã tiến độ">${esc(JSON.stringify(S))}</textarea><div class="row2" style="margin-top:8px"><button class="btn soft sm" data-act="copy">Sao chép mã</button></div><p class="note">Dán mã này vào trình duyệt khác để chuyển tiến độ sang.</p>`;
  if (m.panel === 'import') panel = `<textarea id="bk" aria-label="Dán mã tiến độ" placeholder="Dán mã tiến độ vào đây"></textarea><div class="row2" style="margin-top:8px"><button class="btn soft sm" data-act="import">Nhập tiến độ</button></div><p class="note">Nhập sẽ thay toàn bộ tiến độ hiện tại.</p>`;
  return `<div class="sheet wide" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="mt">
    <div class="sh-h"><div><h2 id="mt">Cài đặt</h2><p>Tiến độ được lưu ngay trong trình duyệt này.</p></div><button class="icon-btn" data-act="closem" aria-label="Đóng">${ic('x')}</button></div>
    <div class="set-row"><div><b>Thẻ mới mỗi ngày</b><small>Áp dụng riêng cho từ vựng và Kanji</small></div>
      <div class="step"><button data-act="npd" data-v="-5" aria-label="Giảm">−</button><output>${S.set.newPerDay}</output><button data-act="npd" data-v="5" aria-label="Tăng">+</button></div></div>
    <div class="set-row col"><div><b>Chiều thẻ từ vựng</b><small>Mỗi chiều có lịch ôn riêng</small></div>${seg('vdir', [['jp', 'Nhật → Việt'], ['vi', 'Việt → Nhật'], ['both', 'Cả hai']])}</div>
    <div class="set-row col"><div><b>Chiều thẻ Kanji</b></div>${seg('kdir', [['k2m', 'Chữ → Nghĩa'], ['m2k', 'Nghĩa → Chữ'], ['both', 'Cả hai']])}</div>
    ${SPEAK_OK ? sw('speak', 'Tự đọc từ vựng', 'Đọc to khi hiện thẻ Nhật → Việt') : ''}
    ${sw('shuffle', 'Xáo trộn thẻ mới', 'Tắt thì thẻ mới đi theo thứ tự bài')}
    <div class="set-row col"><div><b>Sao lưu tiến độ</b><small>Xuất mã để lưu hoặc chuyển sang máy khác</small></div>
      <div class="row2"><button class="btn ghost sm" data-act="panel" data-v="export">Xuất mã</button><button class="btn ghost sm" data-act="panel" data-v="import">Nhập mã</button></div>${panel}</div>
    <div class="set-row"><div><b class="danger">Xóa toàn bộ tiến độ</b><small>Không thể hoàn tác</small></div>
      <button class="btn ghost sm danger" data-act="reset">${m.confirm ? 'Bấm lần nữa để xóa' : 'Xóa'}</button></div>
  </div>`;
}
function renderModal() {
  const el = $('#modal'), m = V.modal;
  if (!m) { el.innerHTML = ''; return; }
  const old = $('.sheet', el), keep = old ? old.scrollTop : 0;
  const body = m.t === 'deck' ? deckModal(m) : m.t === 'detail' ? detailModal(m) : settingsModal(m);
  el.innerHTML = `<div class="scrim" data-act="scrim">${body}</div>`;
  const sh = $('.sheet', el);
  if (sh) { sh.scrollTop = keep; if (!m.focused) { sh.focus({ preventScroll: true }); m.focused = true; } }
}
function closeModal() { V.modal = null; renderModal(); }

let toastT = 0;
function toast(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 2400);
}

/* =========================================================
   VẼ & SỰ KIỆN
   ========================================================= */
function renderAll() {
  if (!V.ready) {
    $('#app').innerHTML = V.err
      ? `<div class="load"><div>Không tải được dữ liệu thẻ.</div><button class="btn primary" data-act="retry">Thử lại</button></div>`
      : `<div class="load"><div class="kg jp" style="font-size:80px">学</div><div>Đang tải thẻ…</div></div>`;
    return;
  }
  if (sess) renderStudy(); else renderHome();
  renderModal();
}

function openDecks(decks, name) {
  const t = V.tab;
  V.modal = { t: 'deck', type: t, decks, name };
  renderModal();
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act, d = a.dataset;
  switch (act) {
    case 'scrim': if (e.target === a) closeModal(); break;
    case 'closem': closeModal(); break;
    case 'tab': V.tab = d.v; S.set.tab = d.v; V.lim = 60; save(); renderAll(); window.scrollTo(0, 0); break;
    case 'settings': V.modal = { t: 'set' }; renderModal(); break;
    case 'tog': { const s = V.sel[V.tab]; const n = +d.d; s.has(n) ? s.delete(n) : s.add(n); renderHome(); break; }
    case 'clear': V.sel[V.tab].clear(); renderHome(); break;
    case 'deck': { const n = +d.d, dk = deckList(V.tab).find(x => x.d === n); openDecks([n], dk.name); break; }
    case 'deck-sel': { const ds = [...V.sel[V.tab]].sort((x, y) => x - y); openDecks(ds, ds.length + (V.tab === 'v' ? ' bài đã chọn' : ' nhóm đã chọn')); break; }
    case 'go': {
      if (V.modal && V.modal.t === 'deck') startSession(V.modal.type, V.modal.decks, d.mode);
      else startSession(V.tab, null, d.mode);
      break;
    }
    case 'more-new': startSession(sess.type, sess.decks, 'more'); break;
    case 'reveal': reveal(); break;
    case 'rate': rate(+d.r); break;
    case 'undo': undo(); break;
    case 'exit': exitStudy(); break;
    case 'speak': speak(d.t); break;
    case 'detail': V.modal = { t: 'detail', type: d.t, i: +d.i }; renderModal(); break;
    case 'sf': V.sf = d.v; V.lim = 60; renderHome(); break;
    case 'more': V.lim += 60; $('#results').innerHTML = resultsHTML(); break;
    case 'set': S.set[d.k] = d.v; save(); renderAll(); break;
    case 'swt': S.set[d.k] = !S.set[d.k]; save(); renderAll(); break;
    case 'npd': S.set.newPerDay = Math.min(100, Math.max(5, S.set.newPerDay + +d.v)); save(); renderAll(); break;
    case 'panel': V.modal.panel = d.v; renderModal(); { const b = $('#bk'); if (b && d.v === 'export') b.focus(); } break;
    case 'copy': {
      const b = $('#bk'), txt = b ? b.value : '';
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Đã sao chép mã tiến độ')).catch(() => { if (b) { b.select(); toast('Chọn xong, bấm Ctrl+C để sao chép'); } });
      break;
    }
    case 'import': {
      const b = $('#bk');
      try {
        const o = JSON.parse(b.value.trim());
        if (!o || typeof o.cards !== 'object' || !o.cards) throw 0;
        S = { cards: o.cards, log: o.log || {}, set: Object.assign({}, S.set, o.set || {}) };
        flush(); V.modal = null; renderAll(); toast('Đã nhập tiến độ');
      } catch (err) { toast('Mã không hợp lệ, hãy dán lại đầy đủ'); }
      break;
    }
    case 'reset':
      if (!V.modal.confirm) { V.modal.confirm = true; renderModal(); setTimeout(() => { if (V.modal && V.modal.confirm) { V.modal.confirm = false; renderModal(); } }, 4000); }
      else { S.cards = {}; S.log = {}; flush(); V.modal = null; V.sel.v.clear(); V.sel.k.clear(); renderAll(); toast('Đã xóa tiến độ'); }
      break;
    case 'retry': loadData(); break;
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'q') { V.q = e.target.value; V.lim = 60; $('#results').innerHTML = resultsHTML(); }
});

document.addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input,textarea')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (V.modal) { if (e.key === 'Escape') closeModal(); return; }
  if (!sess || sess.done) return;
  const k = e.key;
  if (k === 'Escape') { exitStudy(); return; }
  if (k === 'z' || k === 'Z') { undo(); return; }
  if (k === 'p' || k === 'P') { speak(currentSpeakText()); return; }
  if (!sess.shown) { if (k === ' ' || k === 'Enter') { e.preventDefault(); reveal(); } return; }
  if (k === ' ' || k === 'Enter') { e.preventDefault(); rate(3); return; }
  if (['1', '2', '3', '4'].includes(k)) rate(sess.mode === 'cram' ? (k === '1' ? 1 : 3) : +k);
});

/* ---------- khởi động ---------- */
function loadData() {
  V.err = false; renderAll();
  const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
  Promise.all([get('vocab.json'), get('kanji.json')]).then(([a, b]) => {
    VOC = prepVocab(a); KAN = prepKanji(b); V.ready = true; renderAll();
  }).catch(() => { V.err = true; renderAll(); });
}
loadData();
})();
