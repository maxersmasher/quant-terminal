// Quant Terminal: the page. Data comes from this site's own /api routes.
const $ = id => document.getElementById(id), qa = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const V = new URL(import.meta.url).search;
const mix = (a, b, t) => a + (b - a) * t, ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const ok = v => typeof v === 'number' && isFinite(v);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k) { try { return localStorage.getItem(k) } catch { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch { } } };
const TEST = location.search.includes('test3d');

let mode = store.get('qt-mode') === 'pro' ? 'pro' : 'simple', shapeOf = store.get('qt-shape') === 'line' ? 'line' : 'candles';
let tab = 'over', view = 'home', cur = null, range = '6mo', auto = !calm, idx = 0, metric = 'net_income', span = 'year', group = -1, allOwners = false;

/* ---------- words and numbers ---------- */
const SIGN = { INR: '₹', USD: '$', EUR: '€', GBP: '£', JPY: '¥', CNY: 'CN¥', HKD: 'HK$', TWD: 'NT$', KRW: '₩', CHF: 'CHF ', CAD: 'C$', AUD: 'A$', SGD: 'S$', BRL: 'R$' };
const PENCE = { GBp: ['£', 'p'], ZAc: ['R', 'c'], ILA: ['₪', ' ag'] };
const sign = c => PENCE[c]?.[0] ?? SIGN[c] ?? (c ? c + ' ' : '');
const loc = d => d.ccy === 'INR' ? 'en-IN' : 'en-US';
const px = (d, v) => { const n = /JPY|KRW/.test(d.ccy) ? 0 : 2, s = v.toLocaleString(loc(d), { minimumFractionDigits: n, maximumFractionDigits: n }); return PENCE[d.ccy] ? s + PENCE[d.ccy][1] : sign(d.ccy) + s };
const num = v => String(v).replace('-', '−');
const pct = (v, p = 2) => { const s = Math.abs(v).toFixed(p); return (+s === 0 ? '' : v > 0 ? '+' : '−') + s + '%' };
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const q = (a, b) => ok(a) && ok(b) && b !== 0 ? a / b * 100 : null;
const day = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fmtD = (t, o) => t.toLocaleDateString('en-GB', o).replace(',', '').replace('Sept', 'Sep');
const dm = t => fmtD(t, { day: 'numeric', month: 'short' }), full = t => fmtD(t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), dmy = t => fmtD(t, { day: 'numeric', month: 'short', year: 'numeric' }), my = t => fmtD(t, { month: 'short', year: 'numeric' });
/* statements arrive in crore (rupees) or millions (everything else), with the unit spelled out */
function unit(d) { const u = d.an?.metrics.fundamentals.unit || '', m = /^([A-Z]{3}) (crore|million)$/.exec(u), inr = /crore/.test(u); return { s: m ? sign(m[1]) : '', inr, label: m ? `${sign(m[1]).trim()} ${m[2]}` : inr ? 'crore' : 'million' } }
function big(d, v) { const { s, inr } = unit(d), a = Math.abs(v), n = v < 0 ? '−' : ''; if (inr) return a >= 1e5 ? `${n}${s}${(a / 1e5).toFixed(2)} lakh crore` : `${n}${s}${Math.round(a).toLocaleString('en-IN')} crore`; return a >= 1e6 ? `${n}${s}${(a / 1e6).toFixed(2)} trillion` : a >= 1e3 ? `${n}${s}${(a / 1e3).toFixed(1)} billion` : `${n}${s}${Math.round(a)} million` }
const plain = (d, v) => (v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString(unit(d).inr ? 'en-IN' : 'en-US');
const yearSpan = e => { if (!e) return ''; const b = day(e), a = new Date(b.getFullYear(), b.getMonth() - 11, 1); return `${my(a)} to ${my(b)}` };
const qSpan = e => { if (!e) return ''; const b = day(e), a = new Date(b.getFullYear(), b.getMonth() - 2, 1); return `${fmtD(a, { month: 'short' })} to ${my(b)}` };

/* ---------- data ---------- */
const cache = new Map();
async function api(path) { const r = await fetch('/api/' + path); if (!r.ok) { let m = ''; try { m = (await r.json()).detail } catch { } const e = new Error(m || 'The server did not answer'); e.status = r.status; throw e } return r.json() }
function company(c) { let d = cache.get(c.sym); if (!d || Date.now() - d.at > 9e5) { d = { sym: c.sym, name: c.name || c.sym, ex: c.ex || '', at: Date.now(), px: {}, job: {} }; cache.set(c.sym, d) } if (c.name && d.name === d.sym) d.name = c.name; return d }
const once = (d, k, f) => d.job[k] ??= f().catch(e => { delete d.job[k]; throw e });
const prices = (d, r = '6mo') => once(d, 'px' + r, async () => { const p = await api(`prices/${encodeURIComponent(d.sym)}?range=${r}`); p.t = p.t.map(day); d.px[r] = p; d.ccy = p.currency; return p });
const analytics = d => once(d, 'an', async () => { const a = await api('analytics/' + encodeURIComponent(d.sym)); d.an = a; d.aerr = null; if (a.facts?.name && (d.name === d.sym || d.name === d.name.toUpperCase())) d.name = a.facts.name; return a });
const owners = d => once(d, 'ow', async () => d.own = await api('owners/' + encodeURIComponent(d.sym)));
const news = d => once(d, 'nw', async () => { await d.job.an?.catch(() => 0); d.news = (await api('news/' + encodeURIComponent(d.name))).articles });

/* ---------- price chart ---------- */
const box = $('chart'), cv = $('line'), cx = cv.getContext('2d'), N = 160;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), GOLD = rgb('#f0b23e'), UP = rgb('#5fd0a0'), DOWN = rgb('#ff8674');
const resample = a => Array.from({ length: N }, (_, i) => { const p = i / (N - 1) * (a.length - 1), k = Math.floor(p); return mix(a[k], a[k + 1] ?? a[k], p - k) });
let S = null, raf = 0, hov = null, side0 = 78;
const plot = () => ({ x: 2, y: 16, w: box.clientWidth - side0, h: box.clientHeight - 50 });
function win() {
  const p = cur.px[range] || cur.px['6mo']; cx.font = '600 14px Anek'; side0 = Math.max(innerWidth < 760 ? 62 : 78, cx.measureText(Math.max(...p.h).toLocaleString(loc(cur), { maximumFractionDigits: 0 }) + (Math.max(...p.h) < 1000 ? '.00' : '')).width + 26);
  const L = p.c.length, n = range === '1m' ? Math.min(22, L) : range === '3m' ? Math.min(64, L) : L, k = L - n, cut = a => a.slice(k), w = { k, all: p, t: cut(p.t), o: cut(p.o), h: cut(p.h), l: cut(p.l), c: cut(p.c), v: cut(p.v) };
  w.candles = mode === 'pro' && shapeOf === 'candles' && plot().w / n >= 2.6;
  const lo = Math.min(...(w.candles ? w.l : w.c)), hi = Math.max(...(w.candles ? w.h : w.c)), pad = (hi - lo) * .06 || hi * .01 || 1;
  return { ...w, lo: lo - pad, hi: hi + pad, col: w.c[n - 1] >= w.c[0] ? UP : DOWN }
}
function csize() { const r = devicePixelRatio || 1, w = box.clientWidth, h = box.clientHeight; if (!w) return; cv.width = w * r; cv.height = h * r; cx.setTransform(r, 0, 0, r, 0, 0) }
function ticks(lo, hi) { const raw = (hi - lo) / 4, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw), o = []; for (let v = Math.ceil(lo / s) * s; v <= hi; v += s) o.push(v); return [o, s] }
const average = (p, i) => { const a = p.slice(Math.max(0, i - 14), i + 1); return a.reduce((x, y) => x + y) / a.length };
function draw() {
  if (!S || view !== 'company' || !cur.px['6mo']) return;
  const W = box.clientWidth, H = box.clientHeight, r = plot(), { v, lo, hi, c, done } = S, w = win(), n = w.c.length, X = i => r.x + (n > 1 ? i / (n - 1) : 0) * r.w, Y = p => r.y + (1 - (p - lo) / (hi - lo)) * r.h, rg = c.map(Math.round), L = loc(cur);
  cx.clearRect(0, 0, W, H); cx.font = '14px Anek'; cx.textBaseline = 'middle'; cx.lineWidth = 1; cx.textAlign = 'left';
  const [ys, st] = ticks(lo, hi), dec = st < .1 ? 2 : st < 1 ? 1 : 0;
  ys.forEach(p => { const y = Math.round(Y(p)) + .5; if (y < r.y || y > r.y + r.h) return; cx.strokeStyle = '#ffffff12'; cx.beginPath(); cx.moveTo(r.x, y); cx.lineTo(r.x + r.w, y); cx.stroke(); cx.fillStyle = '#b3bfd6'; cx.fillText(p.toLocaleString(L, { minimumFractionDigits: dec, maximumFractionDigits: dec }), r.x + r.w + 12, y) });
  const gap = innerWidth < 760 ? 60 : 84, long = n > 300, end = n > 200 ? dmy(w.t[n - 1]) : dm(w.t[n - 1]), endW = cx.measureText(end).width; let lx = -999;
  w.t.forEach((t, i) => {
    const nm = !i || t.getMonth() !== w.t[i - 1].getMonth(); if (!(n > 300 ? nm && (!i || t.getMonth() % 6 === 0) : n > 40 ? nm : i % 4 === 0)) return;
    const x = X(i), s = !i ? (n > 200 ? dmy(t) : dm(t)) : long ? my(t) : dm(t), half = i ? cx.measureText(s).width / 2 : 0; if (x - half < lx || x + half > r.x + r.w - endW - 14) return;
    lx = x + (i ? half : cx.measureText(s).width) + Math.max(12, gap - 70); cx.strokeStyle = '#ffffff0d'; cx.beginPath(); cx.moveTo(x, r.y); cx.lineTo(x, r.y + r.h); cx.stroke(); cx.fillStyle = '#b3bfd6'; cx.textAlign = i ? 'center' : 'left'; cx.fillText(s, x, r.y + r.h + 19)
  });
  cx.textAlign = 'right'; cx.fillStyle = '#f1f4fa'; cx.fillText(end, r.x + r.w, r.y + r.h + 19);
  const pts = done ? w.c.map((p, i) => [X(i), Y(p)]) : v.map((p, i) => [r.x + i / (N - 1) * r.w, Y(p)]), path = () => { cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(...p) : cx.moveTo(...p)) };
  const curve = (f, color) => { cx.beginPath(); for (let i = 0; i < n; i++) { const y = Y(f(i)); i ? cx.lineTo(X(i), y) : cx.moveTo(X(i), y) } cx.strokeStyle = color; cx.lineWidth = 1.5; cx.stroke() };
  if (mode === 'pro' && done) { const m = Math.max(...w.v); if (m > 0) { const bw = Math.max(1, r.w / n * .62); w.v.forEach((x, i) => { cx.fillStyle = w.c[i] >= w.o[i] ? '#5fd0a033' : '#ff867433'; const h = x / m * r.h * .2; cx.fillRect(X(i) - bw / 2, r.y + r.h - h, bw, h) }) } }
  if (w.candles && done) {
    const bw = Math.max(1.6, Math.min(13, r.w / n * .64));
    for (let i = 0; i < n; i++) { const up = w.c[i] >= w.o[i], x = X(i), a = Y(Math.max(w.o[i], w.c[i])), b = Y(Math.min(w.o[i], w.c[i])); cx.fillStyle = cx.strokeStyle = up ? '#5fd0a0' : '#ff8674'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, Y(w.h[i])); cx.lineTo(x, Y(w.l[i])); cx.stroke(); cx.fillRect(x - bw / 2, a, bw, Math.max(1, b - a)) }
  } else {
    const g = cx.createLinearGradient(0, r.y, 0, r.y + r.h); g.addColorStop(0, `rgba(${rg},.34)`); g.addColorStop(1, `rgba(${rg},0)`); path(); cx.lineTo(r.x + r.w, r.y + r.h); cx.lineTo(r.x, r.y + r.h); cx.fillStyle = g; cx.fill(); cx.lineJoin = 'round';
    path(); for (const [lw, al] of [[13, .07], [7, .13]]) { cx.strokeStyle = `rgba(${rg},${al})`; cx.lineWidth = lw; cx.stroke() } cx.strokeStyle = `rgb(${rg})`; cx.lineWidth = n > 300 ? 1.7 : 2.4; cx.stroke()
  }
  if (mode === 'pro' && done) { const a = w.all.c; if (!w.all.ema) { let e = a[0]; w.all.ema = a.map(x => e += (x - e) * 2 / 16) } curve(i => average(a, w.k + i), '#f0b23e'); curve(i => w.all.ema[w.k + i], '#6f93d8') }
  const pill = (x, y, s, bg, mid) => { const tw = cx.measureText(s).width + 16, l = mid ? Math.max(0, Math.min(W - tw, x - tw / 2)) : Math.min(x, W - tw); cx.fillStyle = bg; cx.beginPath(); cx.roundRect ? cx.roundRect(l, y - 12, tw, 24, 5) : cx.rect(l, y - 12, tw, 24); cx.fill(); cx.fillStyle = '#101a32'; cx.textAlign = 'left'; cx.fillText(s, l + 8, y + 1) };
  const e = [X(n - 1), Y(w.c[n - 1])], short = p => p.toLocaleString(L, { minimumFractionDigits: p < 1000 ? 2 : 0, maximumFractionDigits: p < 1000 ? 2 : 0 }), pd = $('pulse');
  if (done) { pd.style.cssText = `left:${e[0]}px;top:${e[1]}px;background:rgb(${rg})`; if (!w.candles) { cx.fillStyle = `rgb(${rg})`; cx.beginPath(); cx.arc(e[0], e[1], 4.5, 0, 7); cx.fill() } cx.font = '600 14px Anek'; pill(r.x + r.w + 5, e[1], short(w.c[n - 1]), `rgb(${rg})`) } pd.hidden = calm || !done || w.candles;
  const at = hov != null && done ? Math.min(hov, n - 1) : null;
  if (at != null) { const x = X(at), y = Y(w.c[at]); cx.setLineDash([4, 5]); cx.strokeStyle = '#f1f4fa88'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, r.y); cx.lineTo(x, r.y + r.h); cx.moveTo(r.x, y); cx.lineTo(r.x + r.w, y); cx.stroke(); cx.setLineDash([]); cx.fillStyle = '#f1f4fa'; cx.beginPath(); cx.arc(x, y, 5, 0, 7); cx.fill(); pill(r.x + r.w + 5, y, short(w.c[at]), '#f1f4fa'); pill(x, r.y + r.h + 19, full(w.t[at]), '#f1f4fa', 1) }
  const last = at === n - 1;
  $('read').innerHTML = at != null ? `<b>${full(w.t[at])}</b> ${last ? 'latest price' : 'closed at'} <b>${px(cur, w.c[at])}</b>, <span class="${cls(w.c[at] - w.c[0])}">${pct((w.c[at] / w.c[0] - 1) * 100, 1)}</span> since ${n > 200 ? dmy(w.t[0]) : dm(w.t[0])}${mode === 'pro' ? `. Open ${px(cur, w.o[at])}, high ${px(cur, w.h[at])}, low ${px(cur, w.l[at])}, volume ${w.v[at].toLocaleString(L)}` : ''}` : `${full(w.t[0])} to ${full(w.t[n - 1])}. Past prices are adjusted for splits and dividends.${w.all.note ? ' ' + esc(w.all.note) : ''}`
}
function toChart(ms, gold) { const w = win(), t = { v: resample(w.c), lo: w.lo, hi: w.hi, c: w.col }; if (!S || gold) S = { ...t, c: gold ? GOLD : t.c }; const f = S, s = performance.now(); cancelAnimationFrame(raf); if (calm) ms = 0; hov = null; box.style.setProperty('--glow', `rgba(${w.col},.17)`); (function step(n) { const k = ms ? Math.min(1, Math.max(0, (n - s) / ms)) : 1, e = ease(k); S = { v: t.v.map((x, i) => mix(f.v[i], x, e)), lo: mix(f.lo, t.lo, e), hi: mix(f.hi, t.hi, e), c: t.c.map((x, i) => mix(f.c[i], x, e)), done: k >= 1 }; draw(); if (k < 1) raf = requestAnimationFrame(step) })(s) }
const hoverAt = x => { if (!S) return; const r = plot(), b = box.getBoundingClientRect(); hov = Math.round(Math.max(0, Math.min(1, (x - b.left - r.x) / r.w)) * (win().c.length - 1)); draw() };
box.onpointermove = box.onpointerdown = e => hoverAt(e.clientX); box.onpointerleave = box.onblur = () => { hov = null; draw() };
box.onkeydown = e => { if (!S || !/Arrow(Left|Right)/.test(e.key)) return; e.preventDefault(); const n = win().c.length; hov = Math.max(0, Math.min(n - 1, (hov ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1))); draw() };
const markRange = () => qa('#ranges [data-r]').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === range));
qa('#ranges [data-r]').forEach(b => b.onclick = async () => { const d = cur, r = b.dataset.r; if (/y$/.test(r) && !d.px[r]) { b.classList.add('busy'); try { await prices(d, r) } catch { if (cur === d) $('read').textContent = 'Could not load that period. Try again in a minute.'; return } finally { b.classList.remove('busy') } if (cur !== d) return } range = r; markRange(); if (S) toChart(650) });
const markShape = () => { $('shape').hidden = $('key').hidden = mode !== 'pro'; qa('#shape button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === shapeOf)) };
qa('#shape button').forEach(b => b.onclick = () => { shapeOf = b.dataset.s; store.set('qt-shape', shapeOf); markShape(); if (S) toChart(300) });

/* ---------- company page: Simple ---------- */
const GC = ['var(--gold)', 'var(--blue)', 'var(--pale)', '#6b7ca3'];
const NAME = { revenue: 'Revenue', operating_income: 'Operating profit', net_income: 'Net profit', cfo: 'Cash from operations', fcf: 'Free cash flow' };
const MEAN = { revenue: 'Everything the company sold.', operating_income: 'What the main business earned before interest and tax.', net_income: 'What was left for owners after every cost.', cfo: 'Real cash the business brought in.', fcf: 'Cash left after paying for buildings, machines and equipment.' };
const bars = (w = 6) => Array.from({ length: w }, () => '<div class="wait"></div>').join('');
const blank = t => `<p class="none">${t}</p>`;
const warnings = d => { const w = d.an.metrics.warnings || []; return w.length ? `<div class="flag"><b>${w.length === 1 ? 'One thing looks odd' : w.length + ' things look odd'}</b>${w.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '' };
function moves(d) { const { c } = d.px['6mo'], rt = c.slice(1).map((v, i) => (v / c[i] - 1) * 100); return { rt, typ: rt.reduce((a, b) => a + Math.abs(b), 0) / rt.length } }
function dayBars(d) {
  const { rt } = moves(d), t = d.px['6mo'].t, m = Math.max(...rt.map(Math.abs)) || 1, w = 700 / rt.length, mo = t.slice(1).map((x, i) => [x, i]).filter(([x, i]) => !i || x.getMonth() !== t[i].getMonth());
  return `<svg class="days" viewBox="0 0 700 120" preserveAspectRatio="none" role="img" aria-label="Daily price moves, one bar per trading day">${rt.map((v, i) => `<rect x="${(i * w).toFixed(1)}" width="${(w * .72).toFixed(1)}" y="${(v > 0 ? 60 - v / m * 58 : 60).toFixed(1)}" height="${Math.max(.6, Math.abs(v) / m * 58).toFixed(1)}" fill="${v > 0 ? '#5fd0a0' : '#ff8674'}"/>`).join('')}</svg><div class="dax">${mo.filter(([, i], j) => (j || !mo[1] || mo[1][1] > 11) && i < rt.length * .93).map(([x, i]) => `<span style="left:${i / rt.length * 100}%">${dm(x)}</span>`).join('')}</div><p class="dayr" id="dayr">Point at a bar to see its date</p>`
}
const tile = (w, t, ans, vis, exp) => `<section class="tile ${w}"><h2>${t}</h2><p class="ans">${ans}</p><div class="vis">${vis}</div><button class="why" aria-expanded="false">How to read this</button><div class="exp"><div>${exp.filter(Boolean).map(p => `<p>${p}</p>`).join('')}</div></div></section>`;
function coins(pe, C) {
  const whole = Math.min(60, Math.floor(pe)), part = pe - Math.floor(pe), n = whole + (part > .04 && pe < 60 ? 1 : 0) || 1, cols = Math.ceil(n / 10), w = n < 4 ? 300 : Math.max(420, 190 + cols * 66), top = Math.min(10, n);
  const coin = (x, y, c, i, h = 9) => `<g class="cn" style="--i:${i}"><path d="M${x - 27} ${y}v${h}a27 9 0 0 0 54 0v${-h}z" fill="url(#${c}s)"/><ellipse cx="${x}" cy="${y}" rx="27" ry="9" fill="url(#${c}t)"/><ellipse cx="${x}" cy="${y}" rx="19" ry="5.6" fill="none" stroke="#0003"/></g>`;
  return `<svg class="stacks" viewBox="0 ${112 - top * 10.5 - 22} ${w} ${56 + top * 10.5}" preserveAspectRatio="xMinYMid meet" role="img" aria-label="${pe} coins of price for 1 coin of profit"><defs>${[['g', '#ffe09a', '#f0b23e', '#a86a12'], ['u', '#b7f3d8', '#5fd0a0', '#1f8a60']].map(([k, a, b, c]) => `<linearGradient id="${k}t" x1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="${k}s"><stop stop-color="${c}"/><stop offset=".35" stop-color="${a}"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join('')}</defs>${coin(40, 112, 'u', 0)}<text x="40" y="143">earns ${C}1</text>${Array.from({ length: n }, (_, i) => { const x = 170 + (i / 10 | 0) * 66, y = 112 - (i % 10) * 10.5; return i < whole ? coin(x, y, 'g', i + 4) : coin(x, y + 9 - 9 * part, 'g', i + 4, 9 * part) }).join('')}<text x="${170 + (cols - 1) * 33}" y="143">costs ${C}${pe}</text></svg>`
}
function scale(de, C) {
  const an = Math.max(-14, Math.min(14, (de - 1) * 16)), dy = Math.sin(an * Math.PI / 180) * 120;
  const pan = (x, s, c, t, dir) => `<g class="pan" style="--y:${(dir * dy).toFixed(1)}px"><path d="M${x} 38l-34 58h68z" fill="none" stroke="#7f90b8" stroke-width="1.5"/><rect x="${x - s / 2}" y="${96 - s}" width="${s}" height="${s}" rx="${Math.min(6, s / 4)}" fill="url(#${c})"/><path d="M${x - 44} 96h88q-8 13-44 13t-44-13z" fill="#7f90b8"/><text x="${x}" y="130">${t}</text></g>`;
  return `<svg class="scale" viewBox="0 0 400 176" role="img" aria-label="Owners 1, lenders ${de}"><defs><linearGradient id="bo" y2="1" x2="0"><stop stop-color="#a9c4ff"/><stop offset="1" stop-color="#4f7fe0"/></linearGradient><linearGradient id="bl" y2="1" x2="0"><stop stop-color="#ffe09a"/><stop offset="1" stop-color="#e0982a"/></linearGradient></defs><path d="M197 38h6l5 126h-16z" fill="#56678f"/><path d="M150 164h100v7H150z" fill="#56678f"/><g class="beam" style="--a:${an}deg"><rect x="78" y="35" width="244" height="6" rx="3" fill="#b3bfd6"/></g><circle cx="200" cy="38" r="8" fill="#f1f4fa"/>${pan(80, 44, 'bo', `Owners ${C}1`, -1)}${pan(320, de > 0 ? Math.max(8, Math.min(58, 44 * Math.sqrt(de))) : 0, 'bl', `Lenders ${C}${de}`, 1)}</svg>`
}
function fall(c) { let pk = 0, worst = 0, a = 0, b = 0; c.forEach((v, i) => { if (v > c[pk]) pk = i; const x = v / c[pk] - 1; if (x < worst) { worst = x; a = pk; b = i } }); return [a, b, worst * 100] }
function over(d) {
  const M = d.an.metrics, F = M.fundamentals, f = F.multiples, y = F.annual_trend[0], C = sign(d.ccy), p6 = d.px['6mo'], mv = moves(d), [a, b, w] = fall(p6.c), beta = M.beta_against_benchmark;
  const pe = f.pe_ratio, net = f.profit_margin, de = f.debt_to_equity, loss = y && ok(y.net_income) && y.net_income <= 0, missing = "Yahoo doesn't have this for the company.";
  return warnings(d) + `<div class="tiles">` +
    tile('w7', 'How expensive is it?', ok(pe) ? `You pay <strong>${C}${pe}</strong> for every ${C}1 of yearly profit` : loss ? 'It made a loss, so there is no profit to compare the price with' : 'No P/E for this company', ok(pe) ? coins(pe, C) : blank(loss ? 'The usual measure, P/E, divides price by profit. With a loss it means nothing, so people look at sales or cash instead.' : missing), ['This is the P/E ratio. Textbooks read a low number as cheap and a high one as people expecting growth. It only means something next to similar companies.', ok(f.pb_ratio) && `Compared with what the company owns after debts, you pay ${C}${f.pb_ratio} for every ${C}1 (P/B).`]) +
    tile('w5', 'How much does it keep?', !ok(net) ? 'No profit margin for this company' : net < 0 ? `It <strong>loses ${C}${Math.abs(net).toFixed(1)}</strong> on every ${C}100 of sales` : `<strong>${C}${net.toFixed(1)}</strong> of every ${C}100 of sales ends up as profit`, ok(net) ? `<div class="hund" role="img" aria-label="${net} of 100">${Array.from({ length: 100 }, (_, i) => `<i style="--i:${i}" class="${i < Math.min(100, Math.round(Math.abs(net))) ? (net < 0 ? 'l' : 'f') : ''}"></i>`).join('')}</div>` : blank(missing), ['This is the net margin. Shops and carmakers usually keep little, software companies keep more, so compare within the same industry.', ok(f.roe) && (f.roe < 0 ? `It lost ${C}${Math.abs(f.roe)} for every ${C}100 of owners' money in the year (ROE).` : `On owners' money it made ${f.roe}% in the year (ROE). Above 15% is often called good, but one-time gains or heavy debt can push it up.`)]) +
    tile('w5', 'Whose money runs it?', de === 'Negative equity' ? 'It <strong>owes more than it owns</strong>' : ok(de) ? (de === 0 ? 'It has <strong>no debt</strong>' : `<strong>${C}${de}</strong> borrowed for every ${C}1 of owners' money`) : 'No debt figure for this company', ok(de) ? scale(de, C) : blank(de === 'Negative equity' ? 'Its debts are bigger than everything it owns. Textbooks treat that as a warning sign, though some big companies get here by buying back their own shares.' : missing + ' That is normal for many banks, whose debts work differently.'), ["This is debt to equity. Textbooks see more debt as more risk, because lenders get paid before owners do. Power companies normally carry much more than software companies."]) +
    tile('w7', 'How bumpy is the ride?', `On a normal day the price moves about <strong>${mv.typ.toFixed(1)}%</strong>. Its worst fall was <strong>${Math.abs(w).toFixed(1)}%</strong>, from ${dm(p6.t[a])} to ${dm(p6.t[b])}`, dayBars(d), ['Each bar is one trading day, green up and red down. Taller bars mean a rougher ride.', `${ok(beta) ? `When the ${esc(d.an.benchmark_name)} index moved 1%, this share tended to move about ${num(beta)}% (beta). ` : ''}For the bumps it took, it did ${M.sortino_ratio < 0 ? 'worse' : 'better'} than a safe government bond over these 6 months (Sortino).`]) + ownTile(d) + `</div>`
}
function ownTile(d) {
  const o = d.own; let v;
  if (!o) v = d.oerr ? blank('Owner data did not load. Open the Owners tab to try again.') : bars(2);
  else { const g = o.groups.map((x, i) => [...x, i]).filter(x => x[1] > 0); v = (o.names[0] && !o.partial ? `<p class="ans">Largest named owner: <strong>${esc(o.names[0][0])}</strong>, ${o.names[0][1]}%</p>` : '') + (g.length ? `<div class="stack">${g.map(x => `<i style="flex:${x[1]};background:${GC[x[2]]}"></i>`).join('')}</div><div class="leg">${g.map(x => `<span><i style="background:${GC[x[2]]}"></i>${esc(x[0])} ${x[1].toFixed(1)}%</span>`).join('')}</div>` : '') + (g.length || o.names.length ? `<button class="link" data-go="own">${o.names.length ? 'See the names' : 'See the split'}</button>` : blank("Yahoo doesn't list this company's owners.")) }
  return `<section class="tile w12"><h2>Who owns it?</h2>${v}</section>`
}
function res(d) {
  const F = d.an.metrics.fundamentals, Q = span === 'quarter' && F.quarterly_trend.length > 0, src = Q ? F.quarterly_trend : F.annual_trend, keys = Object.keys(NAME).filter(k => src.some(r => ok(r[k])));
  if (!keys.length) return warnings(d) + blank("Yahoo doesn't have this company's results. That is common for funds, new listings and very small companies.");
  const m = keys.includes(metric) ? metric : keys[0], rows = [...src].reverse(), v = rows.map(r => ok(r[m]) ? r[m] : null), n = v.length, many = n > 3, some = v.filter(ok), hi = Math.max(0, ...some), lo = Math.min(0, ...some), t = hi - lo || 1, room = (innerWidth < 760 ? 250 : 300) - (lo < 0 && hi > 0 ? 56 : 28), up = hi / t * room + (hi > 0 ? 28 : 0), dn = -lo / t * room + (lo < 0 ? 28 : 0);
  const a = v[n - 1], bi = Q ? n - 5 : n - 2, b = v[bi], when = Q ? 'in ' + qSpan(rows[n - 1].period_end) : 'in ' + rows[n - 1].year, than = Q ? ' compared with a year before' : '', T = NAME[m];
  const head = !ok(a) ? `No ${T.toLowerCase()} for the latest ${Q ? 'quarter' : 'year'}` : !ok(b) ? `${T} was ${big(d, a)} ${when}` : a < 0 && b < 0 ? `${T} was negative again ${when}` : a < 0 ? `${T} turned negative ${when}` : b <= 0 ? `${T} turned positive ${when}` : `${T} ${a >= b ? 'rose' : 'fell'} ${Math.abs(q(a - b, b)).toFixed(0)}% ${when}${than}`;
  const lab = x => many ? plain(d, x) : big(d, x);
  return (m === 'net_income' ? warnings(d) : '') + `<div class="row2"><div class="chips">${keys.map(k => `<button data-k="${k}" aria-pressed="${k === m}">${NAME[k]}</button>`).join('')}</div>${F.quarterly_trend.length ? `<div class="seg"><button data-span="year" aria-pressed="${!Q}">Yearly</button><button data-span="quarter" aria-pressed="${Q}">Quarterly</button></div>` : ''}</div><p class="head">${head}</p><p class="ans" style="margin-bottom:0">${MEAN[m]}${many ? ` Amounts in ${unit(d).label}.` : ''}</p><div class="colsv ${many ? 'many' : ''}">${v.map(x => `<div class="colv" style="grid-template-rows:${up}px ${dn}px"><div class="half a">${x == null ? '<span class="v">n/a</span>' : x >= 0 ? `<span class="v">${lab(x)}</span><div class="bar" style="height:${x / t * room}px;background-color:${m === 'revenue' ? 'var(--blue)' : 'var(--up)'}"></div>` : ''}</div><div class="half">${x < 0 ? `<div class="bar neg" style="height:${-x / t * room}px;background-color:var(--down)"></div><span class="v down">${lab(x)}</span>` : ''}</div></div>`).join('')}</div><div class="yrs ${many ? 'many' : ''}">${rows.map(r => Q ? `<span>${qSpan(r.period_end)}</span>` : `<span><b>${r.year}</b>${yearSpan(r.period_end)}</span>`).join('')}</div>${F.note ? `<p class="note">${esc(F.note)}</p>` : ''}`
}
function hundred(g) { const tot = g.reduce((a, x) => a + x[1], 0) || 1, p = g.map(x => x[1] / tot * 100), f = p.map(Math.floor); let left = 100 - f.reduce((a, b) => a + b); p.map((x, i) => [x - f[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) f[i]++ }); return f.flatMap((n, i) => Array(n).fill(i)) }
const filing = d => d.own.link ? `<a class="ext" href="${esc(d.own.link)}" target="_blank" rel="noopener">Open the filing</a>` : /\.(NS|BO)$/.test(d.sym) ? `<a class="ext" href="https://www.nseindia.com/companies-listing/corporate-filings-shareholding-pattern" target="_blank" rel="noopener">Find the full filing on NSE</a>` : '';
function own(d) {
  const o = d.own; if (!o) return d.oerr ? `<div class="oops"><h2>Owner data did not load</h2><p>Yahoo may be busy. Wait a few seconds and try again.</p><button class="go1" data-retry="own">Try again</button></div>` : bars(7);
  if (!o.groups.length && !o.names.length) return blank("Yahoo doesn't list this company's owners.") + `<p class="note">${filing(d)}</p>`;
  const g = o.groups, n = o.names.filter(x => group < 0 || x[2] === group), m = Math.max(...o.names.map(x => x[1])), more = n.length > 8 && !allOwners, show = more ? n.slice(0, 8) : n, prom = /^Promoters/.test(g[group]?.[0]);
  return `<div class="ow">${g.length ? `<div><h2>If the company were 100 dots</h2><p class="ans">Tap a colour to see who is in it</p><div class="dots">${hundred(g).map((k, i) => `<button data-g="${k}" tabindex="-1" aria-hidden="true" class="${group >= 0 && group !== k ? 'dim' : ''}"><i style="--i:${i};background-color:${GC[k]}"></i></button>`).join('')}</div><div style="margin-top:18px">${g.map((x, i) => x[1] ? `<button class="grp ${group >= 0 && group !== i ? 'dim' : ''}" data-g="${i}" aria-pressed="${group === i}"><i style="background:${GC[i]}"></i>${esc(x[0])}<b>${x[1].toFixed(2)}%</b></button>` : '').join('')}</div></div>` : ''}
 <div><h2>${group < 0 ? o.partial ? 'Some funds that own it' : 'Named owners' : esc(g[group][0])}</h2><p class="ans">${prom ? 'Founders, their families, group companies and top managers' : o.partial ? 'A partial list. Yahoo leaves out many owners here, and the biggest ones can be missing.' : 'Largest first'}</p>${show.map(x => `<div class="own"><span>${esc(x[0])}</span><b>${x[1].toFixed(2)}%</b><i style="width:${x[1] / m * 100}%;background:${GC[x[2]]}"></i></div>`).join('') || blank(o.names.length ? 'Nobody in this group is named.' : 'Yahoo gives the split but no names for this company.')}${more ? `<button class="link" data-all="1">Show all ${n.length}</button>` : ''}<p class="note">${esc(o.source)}. ${filing(d)}</p></div></div>`
}
function newsList(d) { return d.news ? d.news.length ? `<div class="news">${d.news.filter(a => /^https?:/.test(a.url)).map(a => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.title.replace(new RegExp(' - ' + a.source.replace(/[^\w ]/g, '.') + '$'), ''))}<small>${esc(a.source)}, ${esc(a.date)}</small></a>`).join('')}</div>` : blank('No recent headlines found.') : d.nerr ? blank('Headlines did not load.') : bars(4) }

/* ---------- company page: Pro, one full report ---------- */
function sec(t, a) { return `<section><h2>${t}</h2><dl>${a.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>` }
const na = 'n/a', P = v => ok(v) ? `<span class="${v < 0 ? 'down' : ''}">${num(v.toFixed(1))}%</span>` : na, G = v => ok(v) ? `<span class="${cls(v)}">${pct(v, 1)}</span>` : na, X = (v, s = '') => ok(v) ? num(v) + s : na;
const cap = (d, v) => { if (!ok(v)) return na; const pence = PENCE[d.ccy], s = sign(d.ccy); return d.ccy === 'INR' ? (v >= 1e12 ? `₹${(v / 1e12).toFixed(2)} lakh crore` : `₹${Math.round(v / 1e7).toLocaleString('en-IN')} crore`) : `${s}${v >= 1e12 ? (v / 1e12).toFixed(2) + ' trillion' : v >= 1e9 ? (v / 1e9).toFixed(1) + ' billion' : Math.round(v / 1e6) + ' million'}` };
function side(d) {
  const M = d.an.metrics, f = M.fundamentals.multiples, y = M.fundamentals.annual_trend[0], c = d.px['6mo'].c, n = c.length, back = k => n > k ? (c[n - 1] / c[n - 1 - k] - 1) * 100 : null;
  return sec('Valuation', [['P/E', X(f.pe_ratio)], ['P/B', X(f.pb_ratio)], ['ROE', X(f.roe, '%')], ['Debt to equity', f.debt_to_equity === 'Negative equity' ? 'Negative' : X(f.debt_to_equity)]]) + sec('Risk, 6 months', [['Volatility', X(M.annualized_volatility_pct, '%')], ['Beta', X(M.beta_against_benchmark)], ['Sharpe', X(M.sharpe_ratio)], ['Sortino', X(M.sortino_ratio)], ['Max drawdown', X(M.max_drawdown_pct, '%')]]) + sec('Margins' + (y ? ', ' + y.year : ''), [['Operating', P(f.operating_margin)], ['Net', P(f.profit_margin)], ['Free cash flow', P(y && q(y.fcf, y.revenue))]]) + sec('Return', [['1 month', G(back(21))], ['3 months', G(back(63))], ['6 months', G((c[n - 1] / c[0] - 1) * 100)]])
}
function table(d, rows, keys, head) { return `<div class="tw"><table><tr><th>${unit(d).label}</th>${rows.map(r => `<th>${head(r)}</th>`).join('')}</tr>${keys.map(([t, f]) => `<tr><td>${t}</td>${rows.map((r, i) => `<td>${f(r, i)}</td>`).join('')}</tr>`).join('')}</table></div>` }
function report(d) {
  const M = d.an.metrics, F = M.fundamentals, y = F.annual_trend, k = d.an.facts || {}, p6 = d.px['6mo'], { c, t } = p6, n = c.length, hi = Math.max(...c), lo = Math.min(...c), { rt, typ } = moves(d), bi = rt.indexOf(Math.max(...rt)), wi = rt.indexOf(Math.min(...rt)), l = c[n - 1];
  const cell = j => r => ok(r[j]) ? `<span class="${r[j] < 0 ? 'down' : ''}">${plain(d, r[j])}</span>` : na, gr = j => y[1] && ok(y[1][j]) && y[1][j] > 0 && ok(y[0][j]) ? q(y[0][j] - y[1][j], y[1][j]) : null, capex = r => ok(r.cfo) && ok(r.fcf) ? r.cfo - r.fcf : null, Q = F.quarterly_trend, o = d.own;
  const statements = y.length ? table(d, y, [...Object.keys(NAME).map(j => [NAME[j], cell(j)]), ['Capital spending', r => { const v = capex(r); return ok(v) ? plain(d, v) : na }], ['Revenue growth', (r, i) => y[i + 1] ? P(q(r.revenue - y[i + 1].revenue, y[i + 1].revenue)) : na], ['Operating margin', r => P(q(r.operating_income, r.revenue))], ['Net margin', r => P(q(r.net_income, r.revenue))], ['Free cash flow margin', r => P(q(r.fcf, r.revenue))]], r => r.year) + `<p class="note">${yearSpan(y[0].period_end) ? `${y[0].year} means ${yearSpan(y[0].period_end)}. ` : ''}${esc(F.note)}</p>` : blank("Yahoo doesn't have this company's statements.");
  const own = !o ? (d.oerr ? blank('Owner data did not load.') : bars(5)) : o.groups.length || o.names.length ? `<div class="tw"><table>${o.groups.map((x, i) => x[1] ? `<tr><td><i class="sw" style="background:${GC[i]}"></i>${esc(x[0])}</td><td>${x[1].toFixed(2)}%</td></tr>` : '').join('')}${o.names.length ? `<tr><th>${o.partial ? 'Some funds that own it (partial list)' : 'Named owners'}</th><th>Holding</th></tr>${o.names.map(x => `<tr><td><i class="sw" style="background:${GC[x[2]]}"></i>${esc(x[0])}</td><td>${x[1].toFixed(2)}%</td></tr>`).join('')}` : ''}</table></div><p class="note">${esc(o.source)}. ${o.names.length ? '' : 'Yahoo gives no names here. '}${filing(d)}</p>` : blank("Yahoo doesn't list this company's owners.") + `<p class="note">${filing(d)}</p>`;
  return `<div class="rep">${(M.warnings || []).map(w => `<div class="flag"><b>Check this</b><span>${esc(w)}</span></div>`).join('')}<section id="p-num" class="r4">${sec('Company', [['Market value', cap(d, k.market_cap)], ['EV to EBITDA', X(k.ev_to_ebitda)], ['Dividends, past 12 months', X(k.dividend_yield, '%')], ['Current ratio', X(k.current_ratio)], ['Industry', esc(k.industry || na)]])}${sec(y[1] ? `Growth, ${y[1].year} to ${y[0].year}` : 'Growth', [['Revenue', G(gr('revenue'))], ['Operating profit', G(gr('operating_income'))], ['Net profit', G(gr('net_income'))], ['Operating cash flow', G(gr('cfo'))], ['Operating cash to net profit', y[0] && ok(y[0].cfo) && y[0].net_income > 0 ? (y[0].cfo / y[0].net_income).toFixed(2) + 'x' : na]])}${sec('Price levels', [['52-week high', ok(k.week52_high) ? px(d, k.week52_high) : na], ['52-week low', ok(k.week52_low) ? px(d, k.week52_low) : na], [`6-month high, ${dm(t[c.indexOf(hi)])}`, px(d, hi)], [`6-month low, ${dm(t[c.indexOf(lo)])}`, px(d, lo)], ['15-day average', px(d, average(c, n - 1))]])}${sec('Daily moves, 6 months', [[`Best, ${dm(t[bi + 1])}`, G(rt[bi])], [`Worst, ${dm(t[wi + 1])}`, G(rt[wi])], ['Typical move', typ.toFixed(1) + '%'], ['Up days', `${rt.filter(v => v > 0).length} of ${rt.length}`], ['Beta measured against', esc(d.an.benchmark_name)]])}</section>
 <div class="r2"><div><section id="p-st"><h2>Yearly statements</h2>${statements}</section>${Q.length ? `<section style="margin-top:26px"><h2>Quarterly results</h2>${table(d, Q, ['revenue', 'operating_income', 'net_income'].map(j => [NAME[j], cell(j)]).concat([['Net margin', r => P(q(r.net_income, r.revenue))]]), r => my(day(r.period_end)))}<p class="note">Each column is the 3 months ending in that month.</p></section>` : ''}</div><section id="p-own"><h2>Owners</h2>${own}</section></div>
 <div class="r2"><section id="p-day"><h2>Every daily move, 6 months</h2>${dayBars(d)}</section><section><h2>Last 10 trading days</h2><div class="tw"><table><tr><th>Date</th><th>Price</th><th>Change</th></tr>${Array.from({ length: Math.min(10, n - 1) }, (_, k) => n - 1 - k).map(i => { const v = (c[i] / c[i - 1] - 1) * 100; return `<tr><td>${full(t[i])}</td><td>${px(d, c[i])}</td><td class="${cls(v)}">${pct(v)}</td></tr>` }).join('')}</table></div></section></div>
 <section id="p-news" style="margin-top:26px"><h2>News</h2>${newsList(d)}</section></div>`
}
const TABS = { simple: [['over', 'Overview'], ['res', 'Results'], ['own', 'Owners'], ['news', 'News']], pro: [['p-num', 'Ratios'], ['p-st', 'Statements'], ['p-own', 'Owners'], ['p-day', 'Daily prices'], ['p-news', 'News']] };
function render(play) {
  const b = $('body'), d = cur, pro = mode === 'pro', T = TABS[mode];
  if ($('tabs').dataset.k !== mode) { $('tabs').dataset.k = mode; $('tabs').setAttribute('role', pro ? 'navigation' : 'tablist'); $('tabs').innerHTML = T.map(([k, t]) => `<button ${pro ? '' : 'role="tab"'} data-t="${k}">${t}</button>`).join('') + '<i class="ink"></i>' }
  if (!pro) qa('#tabs button').forEach(x => { const on = x.dataset.t === tab; x.setAttribute('aria-selected', on); if (on) { const k = $('tabs').querySelector('.ink'); k.style.width = x.offsetWidth + 'px'; k.style.transform = `translateX(${x.offsetLeft}px)` } });
  const wait = !d.an || !d.px['6mo'];
  $('side').innerHTML = pro ? wait ? (d.aerr ? '' : `<section>${bars(5)}</section><section>${bars(5)}</section>`) : side(d) : '';
  if (d.aerr) b.innerHTML = `<div class="oops"><h2>The numbers for this company did not load</h2><p>${d.aerr.status === 404 ? "Yahoo doesn't have enough data for this symbol." : 'Yahoo may be busy. Wait a few seconds and try again.'}</p><button class="go1" data-retry="an">Try again</button></div>`;
  else if (wait) b.innerHTML = pro ? `<div class="r4 rep">${bars(8)}</div>` : `<div class="tiles">${['w7', 'w5', 'w5', 'w7'].map(w => `<div class="tile wt ${w}">${bars(4)}</div>`).join('')}</div>`;
  else b.innerHTML = pro ? report(d) : { over, res, own, news: newsList }[tab](d);
  b.classList.toggle('play', !!play && !wait);
  if (d.an) $('foot').textContent = `Data from Yahoo Finance, checked ${new Date(d.an.metrics.updated_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}. It can contain errors. This page explains numbers and never tells you what to buy or sell.`;
  if (play && !calm && !wait) { if (pro) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 }); else { b.querySelectorAll('.tile,.flag,.ow>div,.chips,.colsv,.news a').forEach((e, i) => e.animate([{ opacity: 0, transform: 'perspective(1100px) translateY(46px) rotateX(-13deg)' }, { opacity: 1, transform: 'none' }], { duration: 760, delay: i * 75, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' })); grow(90) } }
}
const grow = gap => { if (!calm) qa('.bar', $('body')).forEach((e, i) => e.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 500, delay: i * gap, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })) };
function setTab(t) { if (mode === 'pro') { $(t)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); return } tab = t; group = -1; allOwners = false; const y = $('tabs').getBoundingClientRect().top; if (t === 'own' && cur.oerr) load(cur); render(true); if (y <= 0) scrollTo(0, $('body').getBoundingClientRect().top + scrollY - 80) }
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.t) };
$('tabs').onkeydown = e => { if (mode === 'pro' || !/Arrow(Left|Right)/.test(e.key)) return; const t = TABS.simple.map(x => x[0]); setTab(t[(t.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : t.length - 1)) % t.length]); $('tabs').querySelector('[aria-selected=true]').focus() };
$('body').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset, again = sel => { render(false); $('body').querySelector(sel)?.focus({ preventScroll: true }) };
  if (b.classList.contains('why')) b.setAttribute('aria-expanded', b.nextElementSibling.classList.toggle('on'));
  else if (s.go) setTab(s.go); else if (s.retry) { load(cur); render(false) } else if (s.all) { allOwners = true; render(false) }
  else if (s.k) { metric = s.k; again(`[data-k="${s.k}"]`); grow(60) } else if (s.span) { span = s.span; again(`[data-span="${s.span}"]`); grow(60) } else if (s.g != null) { const g = +s.g; group = group === g ? -1 : g; again(`.grp[data-g="${g}"]`) }
};
function dayAt(s, x) { const b = s.getBoundingClientRect(), rt = moves(cur).rt, i = Math.max(0, Math.min(rt.length - 1, Math.floor((x - b.left) / b.width * rt.length))); qa('rect', s).forEach((r, j) => r.style.opacity = j === i ? 1 : .38); $('dayr').innerHTML = `<b>${full(cur.px['6mo'].t[i + 1])}</b>, <span class="${cls(rt[i])}">${pct(rt[i], 1)}</span>` }
$('body').addEventListener('pointermove', e => { const t = e.target.closest('.tile'); if (t) { const b = t.getBoundingClientRect(); t.style.setProperty('--mx', e.clientX - b.left + 'px'); t.style.setProperty('--my', e.clientY - b.top + 'px') } const s = e.target.closest('.days'); if (s) dayAt(s, e.clientX) });
$('body').addEventListener('pointerdown', e => { const s = e.target.closest('.days'); if (s) dayAt(s, e.clientX) });

/* ---------- 3D world, or pictures where 3D is not possible ---------- */
/* Share prices from 24 June to 24 December 2026. Only the intro and the background city use them. */
const SNAP = [{"name": "Tata Motors Passenger Vehicles", "symbol": "TMPV.NS", "c": [349.7, 353.2, 345.05, 352.2, 347.8, 345.95, 344.1, 347.05, 342.3, 332.05, 331.5, 337.95, 342.25, 333.35, 333.0, 331.8, 335.6, 336.45, 333.8, 327.7, 324.3, 323.8, 327.65, 324.4, 329.8, 334.2, 339.75, 349.3, 348.55, 349.8, 345.35, 347.0, 347.1, 347.6, 343.0, 349.6, 334.5, 330.2, 322.8, 321.3, 320.25, 317.9, 314.4, 314.25, 313.1, 316.0, 319.4, 308.85, 310.0, 312.75, 312.0, 311.5, 307.0, 306.45, 303.0, 300.5, 301.1, 303.6, 301.0, 314.5, 303.8, 301.65, 300.05, 300.5, 295.0, 290.45, 281.75, 280.95, 283.5, 279.4, 288.65, 285.8, 283.0, 273.0, 279.9, 284.45, 285.85, 283.8, 287.05, 286.85, 278.0, 275.7, 270.0, 264.6, 263.7, 261.2, 263.6, 266.0, 265.4, 272.4, 276.7, 278.5, 293.7, 292.0, 295.0, 299.25, 297.25, 287.4, 262.4, 259.2, 252.55, 263.5, 266.35, 259.0, 262.1, 262.0, 258.0, 260.85, 269.85, 262.85, 260.1, 259.0, 260.65, 262.15, 260.75, 258.0, 266.65, 262.8, 261.6, 257.45, 254.0, 257.1, 251.15, 250.65, 253.0, 249.75]},
  {"name": "Reliance Industries", "symbol": "RELIANCE.NS", "c": [1313.6, 1318.1, 1301.0, 1293.9, 1308.0, 1303.5, 1304.0, 1321.3, 1308.4, 1275.9, 1279.8, 1307.8, 1296.9, 1293.0, 1295.5, 1296.6, 1327.2, 1323.1, 1303.7, 1288.6, 1272.2, 1278.0, 1280.0, 1267.7, 1275.9, 1292.9, 1307.8, 1319.0, 1290.9, 1280.0, 1325.0, 1334.8, 1327.3, 1323.9, 1329.0, 1317.0, 1310.0, 1316.0, 1322.0, 1311.0, 1313.2, 1316.0, 1309.8, 1317.0, 1298.0, 1282.2, 1287.0, 1277.0, 1309.0, 1313.1, 1302.5, 1322.0, 1309.5, 1294.9, 1279.0, 1274.0, 1257.5, 1235.3, 1240.0, 1243.9, 1226.4, 1247.4, 1240.4, 1248.0, 1219.2, 1226.0, 1197.6, 1182.0, 1187.0, 1167.7, 1186.4, 1218.0, 1207.7, 1178.0, 1170.3, 1158.9, 1166.7, 1174.6, 1215.0, 1211.2, 1202.0, 1209.0, 1184.5, 1190.0, 1201.8, 1196.2, 1158.0, 1167.4, 1164.9, 1300.0, 1307.9, 1311.0, 1313.4, 1320.0, 1324.4, 1335.4, 1339.7, 1339.7, 1344.8, 1367.0, 1363.0, 1375.6, 1377.5, 1351.0, 1373.9, 1396.2, 1382.6, 1383.4, 1369.1, 1349.1, 1335.7, 1341.6, 1339.0, 1327.1, 1324.9, 1278.8, 1284.7, 1283.7, 1271.0, 1240.0, 1244.0, 1246.0, 1235.5, 1235.0, 1235.0, 1228.8]},
  {"name": "Infosys", "symbol": "INFY.NS", "c": [1032.94, 1017.88, 1013.48, 978.0, 963.23, 1017.59, 1023.75, 1018.86, 1047.8, 1045.35, 1027.27, 1044.08, 1077.91, 1068.43, 1052.2, 1058.16, 1071.94, 1062.75, 1049.46, 1028.54, 1023.94, 1017.59, 1055.03, 1080.94, 1129.72, 1129.23, 1104.79, 1153.57, 1141.35, 1147.71, 1138.91, 1148.78, 1156.51, 1164.03, 1149.76, 1148.69, 1143.02, 1114.37, 1090.03, 1094.72, 1104.69, 1095.9, 1104.69, 1118.38, 1094.92, 1085.92, 1118.38, 1108.41, 1130.11, 1114.47, 1104.99, 1104.69, 1063.15, 1057.77, 1011.82, 1013.29, 1014.46, 1052.88, 1036.26, 1034.89, 1027.85, 1015.24, 1006.35, 997.65, 991.78, 977.8, 980.73, 992.66, 971.84, 1011.82, 997.65, 991.15, 969.78, 974.67, 1000.48, 997.16, 1038.31, 1063.63, 1085.14, 1135.2, 1105.38, 1141.84, 1127.52, 1127.96, 1139.89, 1136.96, 1098.0, 1120.82, 1158.46, 1135.0, 1148.1, 1128.2, 1167.4, 1181.4, 1154.1, 1155.0, 1151.2, 1141.5, 1145.1, 1130.0, 1108.8, 1091.9, 1098.0, 1103.4, 1130.0, 1183.0, 1151.3, 1184.4, 1176.7, 1156.0, 1151.8, 1171.3, 1221.9, 1228.9, 1252.8, 1228.0, 1204.0, 1189.2, 1164.1, 1127.8, 1095.2, 1098.9, 1115.0, 1118.1, 1106.0, 1083.5]},
  {"name": "Apple", "symbol": "AAPL", "c": [274.7, 283.32, 281.28, 288.89, 293.9, 308.13, 312.15, 310.16, 312.88, 315.71, 314.81, 316.8, 314.35, 326.97, 332.72, 333.2, 326.06, 327.21, 325.36, 321.14, 332.48, 336.36, 339.53, 337.64, 332.89, 308.41, 302.93, 308.88, 310.5, 311.9, 312.82, 308.03, 304.68, 302.02, 305.03, 305.7, 305.36, 309.79, 316.59, 311.06, 309.12, 310.1, 309.66, 313.21, 314.34, 319.46, 316.61, 324.88, 324.71, 327.96, 319.73, 315.98, 315.1, 326.32, 332.02, 332.83, 331.09, 332.16, 336.74, 335.87, 338.72, 339.49, 336.76, 335.66, 340.81, 338.14, 329.15, 332.77, 330.07, 333.44, 332.64, 333.38, 336.41, 340.16, 336.38, 340.71, 341.01, 342.7, 341.74, 343.2, 342.68, 339.24, 343.73, 347.96, 347.47, 343.65, 346.84, 343.57, 348.65, 344.37, 338.06, 331.65, 349.24, 343.91, 342.11, 350.42, 348.25, 355.36, 354.88, 356.27, 352.78, 351.91, 352.45, 349.21, 342.56, 349.08, 354.07, 355.58, 358.54, 354.0, 351.19, 350.95, 346.85, 345.87, 349.46, 354.05, 352.27, 341.43, 338.65, 332.67, 327.68, 326.57, 328.73, 337.76, 342.01, 341.54, 342.43, 345.67]}];
let W = null, tagEl = [], labels = [], sc = -1, sT = 0, lastT = 0, busy = false, nav = 0; const DUR = 9000, introEl = $('intro');
const SC = [
  { k: 'sky', h: 'This skyline is real', p: "The gold towers follow Apple's share price, day by day, from 25 June to 24 December 2026." },
  { k: 'coins', h: 'What does one coin of profit cost?', p: 'For Reliance in December 2026, about twenty. Every number here can come with a picture and a sentence like that.' },
  { k: 'owners', h: 'See who holds the company', p: 'Infosys as 100 blocks, from its June 2026 filing. The founders and their families hold only 14 of them.' },
  { k: 'odd', h: 'Spot a profit that looks odd', p: 'In its 2026 results, Tata Motors Passenger Vehicles lost money on its business, yet reported a big profit. We point at it. You decide.' },
  { k: 'simple', h: 'Simple shows you pictures', p: 'New to this? Simple asks one question at a time. Each answer is a picture and a plain sentence, with a note on how textbooks read it.' },
  { k: 'pro', h: 'Pro shows you everything', p: 'Know what you are looking for? Pro opens like a report, with the ratios, margins, growth, risk, statements and owners on one page. You can switch any time.' }];
function frame(t, proj) {
  tagEl.forEach((e, i) => { const l = labels[i]; if (!l) return; const [x, y, on] = proj(l); e.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; e.style.visibility = on ? '' : 'hidden' });
  if (view === 'intro') { const dt = Math.min(60, t - lastT); lastT = t; if (!calm && !document.hidden) sT += dt; bar.forEach((e, i) => e.style.setProperty('--p', i < sc ? 1 : i === sc ? Math.min(1, sT / DUR) : 0)); if (sT > DUR && sc < SC.length - 1) scene(sc + 1) }
}
function flat() {
  $('gl').hidden = true; const bx = $('still'); bx.hidden = false; let on = false, zi = 0, pics = null; const want = fetch('/files/scenes.json' + V).then(r => r.json()).then(j => pics = j).catch(() => pics = {});
  const loop = t => { if (!on) return; requestAnimationFrame(loop); frame(t, () => [0, 0, 0]) };
  const show = k => { const p = pics[(innerWidth < 760 ? 'm_' : 'd_') + k]; if (!p || bx.dataset.k !== k) return; const im = new Image(); im.src = p; im.alt = ''; im.className = ++zi % 2 ? 'za' : 'zb'; bx.append(im); im.decode().catch(() => 0).then(() => { im.classList.add('on'); setTimeout(() => { while (bx.children.length > 1 && bx.firstChild !== im) bx.firstChild.remove() }, 900) }) };
  return { flat: 1, seed() { }, setCam() { }, size() { }, fly() { }, stop() { on = false }, start() { if (!on) { on = true; requestAnimationFrame(loop) } }, go(k) { if (k === 'sky') k = view === 'intro' ? 'sky' : 'home'; if (bx.dataset.k !== k) { bx.dataset.k = k; want.then(() => show(k)) } return [] } }
}
async function world() {
  if (location.search.includes('flat')) return flat();
  try { const probe = document.createElement('canvas'); if (!probe.getContext('webgl2')) return flat(); const m = await Promise.race([import('./world.js' + V), new Promise((_, no) => setTimeout(no, 9000, 'too slow to load'))]); return m.create($('gl'), SNAP.map(s => s.c), { still: TEST, onFrame: frame, onSlow() { const k = sc; W = flat(); if (view === 'intro') { W.start(); scene(Math.max(0, k)) } else if (view === 'home') { W.start(); W.go('sky') } } }) } catch (e) { console.warn('3D is off:', e); return flat() }
}
function tag(L) { labels = L; $('tags').innerHTML = L.map(l => `<span><b>${l[3]}</b>${l[4]}</span>`).join(''); tagEl = qa('#tags span'); $('tags').dataset.k = SC[sc]?.k || ''; $('tags').classList.remove('on'); setTimeout(() => $('tags').classList.add('on'), calm ? 0 : 1900) }
function say(h, p) { const w = $('words'); w.classList.remove('in'); setTimeout(() => { let i = 0; $('ih').innerHTML = h.split(' ').map(x => `<span class="wd"><span style="--i:${i++}">${x}</span></span>`).join(' '); $('ip').textContent = p; void w.offsetWidth; w.classList.add('in') }, calm ? 0 : 330) }
function scene(k) { const first = sc < 0, s = SC[k], ends = innerWidth < 760 ? 0 : ['25 Jun', '24 Dec']; sc = k; sT = 0; say(s.h, s.p); const end = k === SC.length - 1; $('next').textContent = end ? 'Start in Pro' : 'Next'; $('alt').hidden = !end; const row = SNAP[3].c; tag(s.k === 'sky' ? W.go('sky', first ? { row, wave: 1, arc: 0, dur: 1500, wait: 1300, ends } : { row, ends }) : W.go(s.k)); W.fly(s.k, first ? 4600 : calm ? 1 : 2500, first ? 700 : 0) }
function show(v) { view = v; document.body.dataset.v = v }
function startIntro() { show('intro'); sc = -1; introEl.hidden = false; $('home').hidden = $('company').hidden = true; W.seed(); W.setCam('open'); W.start(); scene(0) }
function enter() { store.set('qt-seen', '1'); introEl.classList.add('out'); setTimeout(() => { introEl.hidden = true; introEl.classList.remove('out') }, 600); labels = []; $('tags').classList.remove('on'); goHome(2600) }
$('prog').innerHTML = SC.map((s, i) => `<button aria-label="Slide ${i + 1}: ${s.h}"><i></i></button>`).join(''); const bar = qa('#prog i'); qa('#prog button').forEach((b, i) => b.onclick = () => scene(i));
const step = n => { if (view !== 'intro') return; if (n > 0 && sc === SC.length - 1) enter(); else { const k = Math.max(0, Math.min(SC.length - 1, sc + n)); if (k !== sc) scene(k) } };
$('next').onclick = () => { if (sc === SC.length - 1) setMode('pro'); step(1) }; $('alt').onclick = () => { setMode('simple'); enter() }; $('skip').onclick = enter; $('replay').onclick = startIntro;
let sw = null, wh = 0; introEl.onpointerdown = e => sw = e.clientX; introEl.onpointerup = e => { if (sw != null && Math.abs(e.clientX - sw) > 60) step(e.clientX < sw ? 1 : -1); sw = null };
addEventListener('wheel', e => { if (view !== 'intro' || performance.now() - wh < 1300 || Math.abs(e.deltaY) < 12) return; wh = performance.now(); if (e.deltaY < 0 || sc < SC.length - 1) step(e.deltaY > 0 ? 1 : -1) }, { passive: true });
addEventListener('keydown', e => { if (view !== 'intro') return; if (e.key === 'ArrowRight' && sc < SC.length - 1) step(1); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'Escape') enter() });

/* ---------- home ---------- */
const START = SNAP.map(s => ({ sym: s.symbol, name: s.name }));
let list = []; function remember(d) { let r = []; try { r = JSON.parse(store.get('qt-recent') || '[]') } catch { } store.set('qt-recent', JSON.stringify([{ sym: d.sym, name: d.name, ex: d.ex }, ...r.filter(x => x.sym !== d.sym)].slice(0, 4))) }
function buildPicks() {
  let r = []; try { r = JSON.parse(store.get('qt-recent') || '[]').filter(x => x && typeof x.sym === 'string') } catch { }
  list = [...r, ...START.filter(s => !r.some(x => x.sym === s.sym))].slice(0, 4);
  $('picks').innerHTML = list.map((c, i) => `<button class="pick" data-i="${i}"><b>${esc(c.name)}</b><span>&nbsp;</span></button>`).join('');
  qa('.pick').forEach(b => { const i = +b.dataset.i; b.onmouseenter = b.onfocus = () => { if (view === 'home' && !busy && idx !== i) { auto = false; pick(i) } }; b.onclick = () => open(list[i]) });
  list.forEach((c, i) => { const d = company(c); prices(d).then(p => { const b = qa('.pick')[i]; if (list[i] !== c || !b) return; const n = p.c.length, s = (p.c[n - 1] / p.c[0] - 1) * 100; b.lastChild.className = cls(s); b.lastChild.textContent = `${pct(s, 1)} in 6 months`; if (view === 'home' && !busy && (i === idx || !cache.get(list[idx].sym)?.px['6mo'])) pick(i) }).catch(() => { const b = qa('.pick')[i]; if (b) b.lastChild.textContent = '' }) })
}
function caption(t, bad) { $('cap').innerHTML = t; $('cap').dataset.s = bad ? 'err' : '' }
function pick(i, fly) { const c = list[i], p = cache.get(c.sym)?.px['6mo']; idx = i; qa('.pick').forEach((b, j) => b.classList.toggle('on', j === i)); if (!p) { if (fly) W.go('sky', { arc: 1, dur: 1700 }); return } if (!W.flat) caption(`The gold row is <b>${esc(c.name)}</b>, ${dm(p.t[0])} to ${full(p.t[p.t.length - 1])}`); W.go('sky', { row: p.c, arc: fly ? 1 : 0, cols: !fly, dur: fly ? 1700 : 900 }) }
setInterval(() => { if (W && list.length && view === 'home' && auto && !busy && !document.hidden && !$('q1').value) { for (let k = 1; k < 4; k++) { const j = (idx + k) % list.length; if (cache.get(list[j].sym)?.px['6mo']) { pick(j); break } } } }, 5200);
function goHome(ms) { nav++; busy = false; const was = view; show('home'); document.title = 'Quant Terminal'; scrollTo(0, 0); $('company').hidden = true; $('home').hidden = false; $('home').classList.remove('gone', 'in'); void $('home').offsetWidth; $('home').classList.add('in'); caption(''); S = null; W.start(); $('gl').classList.remove('off'); $('still').classList.remove('off'); idx = 0; buildPicks(); const c = cur && was === 'company' && cur.px['6mo']; if (c) W.go('sky', { row: c.c, arc: 0, wave: 1, dur: 1300 }); else pick(0, true); W.fly('home', calm ? 1 : ms) }

/* ---------- into a company and back ---------- */
function load(d) { const mine = () => cur === d && view === 'company'; d.aerr = d.oerr = null; analytics(d).then(() => { if (mine()) { title(d); render(true) } }).catch(e => { d.aerr = e; if (mine()) render(false) }); owners(d).then(() => { if (mine() && d.an) keep() }).catch(() => { d.oerr = 1; if (mine() && d.an) keep() }); news(d).then(() => { if (mine() && d.an && (mode === 'pro' || tab === 'news')) keep() }).catch(() => { d.nerr = 1 }) }
/* redraw when a late part arrives, without closing what the reader has open */
function keep() { const on = qa('.why', $('body')).map(b => b.getAttribute('aria-expanded') === 'true'); render(false); qa('.why', $('body')).forEach((b, i) => { if (on[i]) { b.setAttribute('aria-expanded', true); b.nextElementSibling.classList.add('on') } }) }
function title(d) { $('nm').textContent = d.name; document.title = d.name + ', Quant Terminal'; const p = d.px['6mo'], ex = d.an?.facts?.exchange || d.ex; $('sym').textContent = `${d.sym.replace(/\.(NS|BO)$/, '')}${ex ? ' on ' + ex : ''}${p ? ', latest price on ' + full(p.t[p.t.length - 1]) : ''}`; if (d.name !== d.sym) remember(d) }
function fill(d, wait) { const { c, t } = d.px['6mo'], n = c.length, one = (c[n - 1] / c[n - 2] - 1) * 100, six = (c[n - 1] / c[0] - 1) * 100; title(d); $('chg').innerHTML = `<span class="${cls(one)}">${pct(one)} from the day before</span>, <span class="${cls(six)}">${pct(six)} since ${dm(t[0])}</span>`; const s = performance.now() + wait; (function tick(x) { if (cur !== d) return; const k = calm ? 1 : Math.min(1, Math.max(0, (x - s) / 900)); $('px').textContent = px(d, mix(c[0], c[n - 1], ease(k))); if (k < 1) requestAnimationFrame(tick) })(s - 1) }
function failed(d, e) { return e.status === 404 ? `Yahoo has no recent prices for ${esc(d.name)}. Try another listing of the same company.` : `Could not get ${esc(d.name)} from Yahoo. Wait a few seconds and try again.` }
async function open(c, push = true) {
  const id = ++nav, d = company(c), was = view; auto = false; qa('.sugg').forEach(s => s.hidden = true); $('q1').value = $('q2').value = ''; document.activeElement?.blur?.();
  const px6 = prices(d); analytics(d).catch(() => 0);
  if (was === 'home' && !W.flat && !d.px['6mo']) { busy = true; caption(`Getting prices for <b>${esc(d.name)}</b>`); W.go('sky', { sink: 1, arc: 0, wave: 1, dur: 700 }); try { await Promise.all([px6, new Promise(r => setTimeout(r, 700))]) } catch (e) { if (nav === id) { busy = false; pick(idx); caption(failed(d, e), 1) } return } if (nav !== id) return; caption(`<b>${esc(d.name)}</b>`); W.go('sky', { row: d.px['6mo'].c, arc: 0, wave: 1, dur: 700 }); await new Promise(r => setTimeout(r, calm ? 0 : 1100)); if (nav !== id) return }
  if (push && decodeURIComponent(location.hash) !== '#/' + d.sym) history.pushState(0, '', '#/' + encodeURIComponent(d.sym));
  cur = d; range = '6mo'; tab = 'over'; group = -1; allOwners = false; hov = null; markRange(); show('company'); const co = $('company'); co.hidden = false; scrollTo(0, 0); $('body').innerHTML = ''; $('read').textContent = ''; $('foot').textContent = '';
  const land = () => { S = null; csize(); toChart(700, true); co.classList.add('in'); render(true) };
  if (was === 'home' && !W.flat) {
    busy = true; co.classList.remove('in'); box.style.opacity = 0; $('home').classList.add('gone'); fill(d, 1100); markShape(); csize(); render(false); const r = plot(), b = box.getBoundingClientRect(), w = win(), h = W.head({ x: b.left + r.x, y: b.top + r.y, w: r.w, h: r.h }); W.go('flat', { row: w.c, lo: w.lo, hi: w.hi, H: h.H, arc: 0, dur: calm ? 1 : 1250 }); W.fly(h.v, calm ? 1 : 1350);
    setTimeout(() => { if (nav !== id) return; land(); box.style.opacity = 1; $('gl').classList.add('off'); setTimeout(() => { if (nav !== id) return; $('home').hidden = true; $('home').classList.remove('gone'); busy = false; W.stop() }, 600) }, calm ? 30 : 1400)
  } else {
    $('home').hidden = true; box.style.opacity = 1; $('gl').classList.add('off'); $('still').classList.add('off'); setTimeout(() => { if (nav === id) W.stop() }, 600); co.classList.add('in'); csize();
    if (!d.px['6mo']) { S = null; cx.clearRect(0, 0, 9999, 9999); $('pulse').hidden = true; $('px').textContent = $('chg').textContent = ''; title(d); $('read').textContent = 'Getting prices'; render(false); try { await px6 } catch (e) { if (nav === id) { $('read').innerHTML = failed(d, e); d.aerr = e; render(false) } return } if (nav !== id) return }
    fill(d, 0); if (S && was === 'company') { toChart(700); render(true) } else land()
  }
  load(d)
}
$('back').onclick = () => { if (location.hash) history.pushState(0, '', location.pathname + location.search); goHome(2100) };
addEventListener('popstate', () => { const s = decodeURIComponent(location.hash.slice(2)); if (s) open({ sym: s }, false); else if (view === 'company') goHome(2100) });
function setMode(m) { mode = m; document.body.dataset.m = m; store.set('qt-mode', m); qa('.mode button').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === m)); markShape(); if (view === 'company') { tab = 'over'; render(true); csize(); if (S) toChart(0) } }
qa('.mode button').forEach(b => b.onclick = () => setMode(b.dataset.m));

/* ---------- search ---------- */
['q1', 'q2'].forEach(id => {
  const f = $(id), s = f.nextElementSibling; let hit = [], sel = 0, timer = 0, turn = 0, enter = false;
  const paint = () => { s.innerHTML = hit.map((h, k) => `<button data-i="${k}" class="${k === sel ? 'on' : ''}">${esc(h.name)}<span>${esc(h.sym)}, ${esc(h.ex)}</span></button>`).join(''); s.hidden = false; qa('button', s).forEach(b => b.onclick = () => open(hit[+b.dataset.i])) };
  f.oninput = () => {
    clearTimeout(timer); const t = f.value.trim(), n = ++turn; enter = false; hit = []; if (!t) { s.hidden = true; return }
    timer = setTimeout(async () => { try { const r = await api('search?q=' + encodeURIComponent(t)); if (n !== turn) return; hit = r.results.map(x => ({ sym: x.symbol, name: x.name, ex: x.exchange })); sel = 0; if (hit.length) enter ? open(hit[0]) : paint(); else { s.innerHTML = '<p>No company found. Try its full name or its stock symbol.</p>'; s.hidden = false } } catch { if (n === turn) { s.innerHTML = '<p>Search is not answering. Try again in a moment.</p>'; s.hidden = false } } }, 220)
  };
  f.onkeydown = e => { if (e.key === 'Enter' && f.value.trim()) { if (hit.length) open(hit[sel]); else enter = true } if (e.key === 'Escape') s.hidden = true; if (/Arrow(Up|Down)/.test(e.key) && hit.length) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : hit.length - 1)) % hit.length; paint() } };
  document.addEventListener('pointerdown', e => { if (!f.parentNode.contains(e.target)) s.hidden = true })
});
let rw = innerWidth; addEventListener('resize', () => { W?.size(); if (view === 'company') { csize(); if (S) toChart(0); if (innerWidth !== rw && cur.an) keep() } else if (W && innerWidth !== rw) { if (view === 'home') W.fly('home', 300); else scene(sc) } rw = innerWidth });

/* ---------- start ---------- */
(async () => {
  setMode(mode); const deep = decodeURIComponent(location.hash.slice(2)); W = await world(); try { await document.fonts.ready } catch { }
  if (TEST) window.Q = { get W() { return W }, scene, enter, open, goHome };
  if (deep) { show('link'); open({ sym: deep }, false) } else if (!store.get('qt-seen') || TEST) startIntro(); else { W.setCam('sky'); goHome(2600) }
  window.quality = () => W.flat ? 'pictures' : 'level ' + W.level
})();
