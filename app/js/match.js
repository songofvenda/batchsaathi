// Field finder + closed-set matcher. Pure functions: the app, the evaluation and the unit tests all run this same file.
export const TAU = 3;                       // NEAR MATCH threshold, set on the dev packs only (see eval/)
export const norm = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const strip = s => s.replace(/^0+(?=.)/, ''); // the CDSCO portal stores batch 0431 as 431
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const GENERIC = new Set(('TABLETS TABLET INJECTION CAPSULES CAPSULE SYRUP ORAL SUSPENSION SOLUTION DROPS CREAM OINTMENT WITH PRIVATE LIMITED PHARMA PHARMACEUTICALS ' +
  'PHARMACEUTICAL HEALTHCARE LABORATORIES LABS REMEDIES LIFESCIENCES LIFE SCIENCES INDUSTRIAL AREA PLOT ROAD VILLAGE DIST DISTT INDIA MFG MANUFACTURED BATCH EACH FILM COATED ' +
  'UNDER INVESTIGATION GASTRO RESISTANT SODIUM HYDROCHLORIDE STERILE DRUGS HEALTH CARE BIOTECH NAME BRAND').split(' '));

// ---- edit distance that knows which characters printers and OCR confuse ----
const CONF = new Uint8Array(128 * 128); for (const g of ['0ODQ', '1IL7T', '5S', '8B', '2Z', '6G', 'UV', 'MN', 'CG', '3B', '4A']) for (const a of g) for (const b of g) if (a !== b) CONF[a.charCodeAt(0) * 128 + b.charCodeAt(0)] = 1;
let P = new Float64Array(256), Q = new Float64Array(256);
export function dist(a, b, max = 3) {
  const n = a.length, m = b.length; if (Math.abs(n - m) > max) return 99;
  if (m > 254) return a === b ? 0 : 99;
  for (let j = 0; j <= m; j++) P[j] = j;
  for (let i = 1; i <= n; i++) {
    const x = a.charCodeAt(i - 1); let lo = Q[0] = i;
    for (let j = 1; j <= m; j++) {
      const y = b.charCodeAt(j - 1), s = x === y ? 0 : x < 128 && y < 128 && CONF[x * 128 + y] ? .4 : 1;
      let v = P[j - 1] + s; if (P[j] + 1 < v) v = P[j] + 1; if (Q[j - 1] + 1 < v) v = Q[j - 1] + 1;
      Q[j] = v; if (v < lo) lo = v;
    }
    if (lo > max) return 99; const t = P; P = Q; Q = t;
  }
  return P[m];
}

// ---- fields ----
const fixMon = t => t.replace(/N[O0DQ][VUY]/g, 'NOV').replace(/[0DQ]CT/g, 'OCT').replace(/[5S][EF]P/g, 'SEP').replace(/[0OQ]EC/g, 'DEC').replace(/AU[6C]/g, 'AUG').replace(/[HN]AR(?=[^A-Z]|$)/g, 'MAR'); // same length, so positions hold
export function dates(t) {
  const out = [], y = v => v.length === 2 ? 2000 + +v : +v, add = (i, m, yy) => { if (m >= 1 && m <= 12 && yy >= 2018 && yy <= 2035) out.push({ i, d: `${yy}-${String(m).padStart(2, '0')}` }); };
  const T = fixMon(t.toUpperCase());
  for (const m of T.matchAll(/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|[NH]OV|DEC)[A-Z]*[\s.\-\/,:'’]*(20\d\d|\d\d)(?!\d)/g)) add(m.index, MON[m[1].replace('HOV', 'NOV')], y(m[2]));
  for (const m of T.matchAll(/(?<!\d)(?:\d{1,2}[.\-\/])?([01]?\d)\s?[.\-\/]\s?(20\d\d|\d\d)(?![\d.])/g)) add(m.index, +m[1], y(m[2]));
  return out.sort((a, b) => a.i - b.i);
}
// Dot-matrix 'No' is often read as ND, NB, N0 or NQ, and the space after it is lost: 'B.NDPZ-2414'
const LABEL = /(?:^|[^A-Z])(?:(?:BATCH|8ATCH|L[O0]T)\s*[.,:]*\s*(?:NUMBER|N\s*[O0QDBU])?|[B8]\s*[.,:]*\s*N\s*[O0QDBU]|B\.)\s*[.,:;\-]*\s*/;
const STOP = /\b(?:MFG|MFD|MFO|MF6|EXP|EXPIRY|M\.?R\.?P|MANUF|DATE|RS|USE)\b|MFG|EXP[.: ]|₹/;
export function fields(lines) {
  const L = lines.filter(l => l.text), all = L.map(l => l.text.toUpperCase()), cands = new Map();
  const put = (s, lab, conf) => { s = norm(s); if (s.length < 2 || s.length > 21 || !/\d/.test(s)) return; const o = cands.get(s); if (!o || lab && !o.lab) cands.set(s, { s, lab, conf }); };
  all.forEach((t, i) => {
    const m = t.match(LABEL);
    if (m) {
      let v = t.slice(m.index + m[0].length); const s = v.search(STOP); if (s >= 0) v = v.slice(0, s);
      const parts = v.trim().split(/\s+/).filter(Boolean);
      if (norm(v).length >= 2 && /\d/.test(v)) { put(parts[0], true, L[i].conf); if (parts.length > 1) put(v, true, L[i].conf); if (parts.length > 2) put(parts.slice(0, 2).join(''), true, L[i].conf); }
      else { // value printed beside or below its label
        const a = L[i], near = L.map((l, j) => ({ l, j })).filter(({ l, j }) => j !== i && /\d/.test(l.text) && !STOP.test(all[j]))
          .map(({ l, j }) => { const dy = l.y - a.y, dx = l.x - a.x; return { j, d: Math.abs(dy) < a.h * .7 && dx > 0 ? dx - a.w : dy > 0 && dy < a.h * 2.2 && Math.abs(dx) < a.w ? dy + 40 : 1e9 }; }).sort((x, y) => x.d - y.d)[0];
        if (near && near.d < a.h * 8) put(all[near.j], true, L[near.j].conf);
      }
    }
  });
  all.forEach((t, i) => { const w = t.split(/[\s:;,()]+/); w.forEach((x, k) => {
    if (dates(x).length || /^\W*(\d+([.]\d+)?)?(MG|ML|MCG|IU|GM|G|KG|%|X\d+)?\W*$/.test(x) && !/^\W*\d{4,}\W*$/.test(x)) return;
    put(x, false, L[i].conf); if (w[k + 1] && x.length < 6) put(x + w[k + 1], false, L[i].conf); }); });
  const text = all.join('\n'), ds = [];
  all.forEach((t, i) => dates(t).forEach(d => {
    const before = t.slice(0, d.i), e = before.search(/EXP(?!.*EXP)|USE BEF|BEST BEF/), m = before.search(/M[FE][GDO6](?!.*M[FE][GDO6])|MANUF/); let k = e > m ? 'exp' : m > e ? 'mfg' : '';
    if (!k) { const a = L[i], n = L.map((l, j) => ({ t: all[j], d: Math.abs(l.y - a.y) < a.h * .7 && l.x < a.x ? a.x - l.x - l.w : 1e9 })).filter(o => /EXP|M[FE][GD]/.test(o.t)).sort((x, y) => x.d - y.d)[0]; if (n && n.d < a.h * 10) k = /EXP/.test(n.t) ? 'exp' : 'mfg'; }
    ds.push({ ...d, k }); }));
  const s = ds.map(d => d.d).sort(), exp = ds.find(d => d.k === 'exp')?.d || (s.length > 1 ? s[s.length - 1] : ''), mfg = ds.find(d => d.k === 'mfg')?.d || (s.length > 1 ? s[0] : '');
  return { cands: [...cands.values()], exp, mfg: mfg === exp ? '' : mfg, words: [...new Set(text.split(/[^A-Z0-9]+/).filter(w => w.length >= 4))], squash: norm(text), text };
}

// ---- ledger index ----
const words = s => [...new Set((s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 4 && !GENERIC.has(w) && !/^\d+$/.test(w)))];
export function index(rows) { return rows.map(r => ({ r, b: norm(r.batch), z: strip(norm(r.batch)), pw: words(r.product + ' ' + (r.brand || '')).slice(0, 5), mw: words(r.maker).slice(0, 3) })); }
function overlap(ws, f) {
  if (!ws.length || !f.words.length) return null; let n = 0;
  for (const w of ws) if (f.squash.includes(w) || f.words.some(x => Math.abs(x.length - w.length) < 2 && dist(x, w, 1.4) <= (w.length > 6 ? 1.4 : .8))) n++;
  return n / ws.length;
}

/** Closed-set verification: ask of every listed batch "is this the pack?", using batch, expiry, product and maker together. */
export function verify(f, idx, tau = TAU) {
  let best = null; const hits = [];
  for (const e of idx) {
    let d = 99, c = null;
    for (const k of f.cands) { const max = e.z.length < 5 ? .9 : e.z.length < 7 ? 1.4 : 2.1, v = Math.min(dist(strip(k.s), e.z, max), e.b === e.z ? 99 : dist(k.s, e.b, max)) + (k.lab ? 0 : .01); if (v < d) { d = v; c = k; } }
    if (d > 2.2) continue;
    d = Math.round(d * 10) / 10;
    const exp = f.exp && e.r.exp ? (f.exp === e.r.exp ? 1 : -1) : 0, mfg = f.mfg && e.r.mfg ? (f.mfg === e.r.mfg ? 1 : -1) : 0, prod = overlap(e.pw, f), maker = overlap(e.mw, f);
    const score = 2 + Math.min(2, (e.z.length - 4) * .5) - 2 * d + (c.lab ? 1 : -1) + (exp > 0 ? 1.5 : exp < 0 ? -2 : 0) + (mfg > 0 ? 1 : mfg < 0 ? -1 : 0)
      + (prod === null ? 0 : prod * 3 - 1) + (maker === null ? 0 : maker * 2 - .7);
    const exact = d === 0 && exp >= 0 && (c.lab || e.z.length >= 5) && (exp > 0 || prod >= .5 || maker >= .5) && score >= tau;
    hits.push({ row: e.r, d, score, exact, exp, mfg, prod, maker, read: c.s, lab: c.lab });
  }
  hits.sort((a, b) => b.exact - a.exact || b.score - a.score); best = hits[0];
  const lab = f.cands.find(c => c.lab), verdict = best?.exact ? 'MATCH' : best && (best.score >= tau || f.manual && best.d === 0) ? 'NEAR' : lab ? 'NOT_LISTED' : 'UNREAD';
  return { verdict, best: best || null, others: hits.slice(1, 4).filter(h => h.score >= tau), batch: verdict === 'NOT_LISTED' ? lab.s : best && verdict !== 'UNREAD' ? best.read : lab?.s || '', exp: f.exp, mfg: f.mfg };
}
/** A batch typed by hand. An exact hit with nothing else to confirm it is shown as NEAR MATCH: check the pack by eye. */
export const manual = (batch, exp = '', product = '') => ({ manual: true, cands: [{ s: norm(batch), lab: true, conf: 1 }], exp, mfg: '', words: product.toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 4), squash: norm(product), text: '' });

/** Baseline the problem statement asks us to compare with: read the batch text, then fuzzy-look it up by batch number alone. */
export function lookup(f, idx) {
  const c = f.cands.find(c => c.lab) || f.cands[0]; if (!c) return { score: -99 };
  let s = -99, row = null; for (const e of idx) { const d = dist(strip(c.s), e.z, 3), v = -d / Math.max(4, e.z.length); if (d < 99 && v > s) { s = v; row = e.r; } }
  return { score: s, row };
}
/** GS1 element string (DataMatrix/QR) or Schedule H2 QR text -> fields */
export function parseCode(t) {
  const o = {}; let m; const s = t.replace(/^\](d2|C1|Q3)/, '');
  if (/^\(?01\)?\d{14}/.test(s)) {
    let r = s.replace(/[()]/g, ''); const FIX = { '01': 14, '11': 6, '17': 6 };
    while (r.length > 2) { const ai = r.slice(0, 2); r = r.slice(2); let v; if (FIX[ai]) { v = r.slice(0, FIX[ai]); r = r.slice(FIX[ai]); } else { const g = r.indexOf('\x1d'); v = g < 0 ? r : r.slice(0, g); r = g < 0 ? '' : r.slice(g + 1); }
      if (ai === '10') o.batch = v; if (ai === '17') o.exp = `20${v.slice(0, 2)}-${v.slice(2, 4)}`; if (ai === '11') o.mfg = `20${v.slice(0, 2)}-${v.slice(2, 4)}`; if (ai === '01') o.gtin = v; }
    if (/\(10\)/.test(s) && (m = s.match(/\(10\)([^(]+)/))) o.batch = m[1];
    if (/\(17\)/.test(s) && (m = s.match(/\(17\)(\d{2})(\d{2})/))) o.exp = `20${m[1]}-${m[2]}`;
  }
  return o.batch ? o : null;
}
