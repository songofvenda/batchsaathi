import { T } from './text.js'; import { initOCR, readText, toCanvas, rotate } from './ocr.js'; import { fields, index, verify, manual, parseCode, norm } from './match.js'; import { loadLedger, updateLedger } from './ledger.js';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let lang = localStorage.lang || 'mr', L, idx = [], rows = [], last = null, stream = null, ready = false; const audio = new Audio();
const ym = d => d ? new Date(d + '-01T00:00').toLocaleDateString(lang + '-IN-u-nu-latn', { month: 'short', year: 'numeric' }) : '–';

function paint() { L = T[lang]; document.documentElement.lang = lang; $('#lang').value = lang; document.querySelectorAll('[data-t]').forEach(e => e.textContent = L[e.dataset.t]); $('#hint').textContent = L.hint; $('#q').placeholder = L.q; $('#q').ariaLabel = L.q; snapLabel(); net(); info(); if (last) show(last, false); drawLog(); }
function snapLabel() { $('#snap').textContent = !ready ? L.loading : stream ? L.snap : L.cam; $('#snap').disabled = !ready; }
function net() { const o = navigator.onLine; $('#net').textContent = o ? L.on : L.off; $('#net').className = o ? '' : 'off'; }
function go(id) { for (const s of document.querySelectorAll('main>section')) s.hidden = s.id !== id; document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.go === id || id === 'result' && b.dataset.go === 'scan')); scrollTo(0, 0); if (id === 'scan') { $('#shot').hidden = true; $('#cam').hidden = false; } }

async function camera() { try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); $('#cam').srcObject = stream; await $('#cam').play(); } catch (e) { $('#file').click(); } snapLabel(); }

export async function check(img) {
  const c = toCanvas(img), sh = $('#shot'), t0 = performance.now(); sh.width = c.width; sh.height = c.height; sh.getContext('2d').drawImage(c, 0, 0); sh.hidden = false; $('#cam').hidden = true; $('#busy b').textContent = L.reading; $('#busy').hidden = false; $('#snap').disabled = true;
  await new Promise(r => setTimeout(r, 30));
  try {
    let res, f; const s = toCanvas(c, 720), g = s.getContext('2d').getImageData(0, 0, s.width, s.height), qr = self.jsQR?.(g.data, s.width, s.height, { inversionAttempts: 'dontInvert' }), code = qr && parseCode(qr.data);
    f = fields(await readText(c)); if (code) { f.cands.unshift({ s: norm(code.batch), lab: true, conf: 1 }); f.exp = code.exp || f.exp; f.mfg = code.mfg || f.mfg; }
    res = verify(f, idx);
    if (res.verdict === 'UNREAD') for (const q of [1, 3]) { const f2 = fields(await readText(rotate(c, q))), r2 = verify(f2, idx); if (r2.verdict !== 'UNREAD') { res = r2; f = f2; break; } }
    last = { ...res, ms: performance.now() - t0, code: !!code }; show(last, true); return last;
  } finally { $('#busy').hidden = true; $('#snap').disabled = false; }
}
function mark(a, b) { // highlight characters that differ from the other string
  const A = a.toUpperCase(), B = b.toUpperCase(), n = A.length, m = B.length, D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i && j ? 0 : i + j));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + (A[i - 1] !== B[j - 1]), D[i - 1][j] + 1, D[i][j - 1] + 1);
  let i = n, j = m, o = ''; while (i > 0) { if (j > 0 && D[i][j] === D[i - 1][j - 1] + (A[i - 1] !== B[j - 1])) { o = (A[i - 1] === B[j - 1] ? esc(A[i - 1]) : `<u>${esc(A[i - 1])}</u>`) + o; i--; j--; } else if (j > 0 && D[i][j] === D[i][j - 1] + 1) j--; else { o = `<u>${esc(A[i - 1])}</u>` + o; i--; } } return o;
}
function show(r, sound) {
  const v = r.verdict, hit = v === 'MATCH' || v === 'NEAR', w = r.best?.row, read = r.batch || '–', lb = w && norm(w.batch);
  const tr = (h, a, b) => `<tr><th>${h}</th><td>${a}</td>${hit ? `<td>${b}</td>` : ''}</tr>`;
  $('#result').innerHTML = `<div class="v ${v}"><h1>${L[v]}</h1><p>${L[v + 's']}</p>${w?.kind === 'spurious' && hit ? `<p><b>${L.fake}</b></p>` : ''}${r.ms ? `<small>${L.secs((r.ms / 1000).toFixed(1))}</small>` : ''}</div>
  <div class="card"><h2>${L.what}</h2><ol>${L['steps' + v].map(s => `<li>${s}</li>`).join('')}</ol></div>
  ${v === 'UNREAD' ? '' : `<div class="card"><table>${hit ? `<tr><th></th><th>${L.pack}</th><th>${L.alert}</th></tr>` : ''}${tr(L.batch, `<span class="mono">${hit ? mark(read, lb) : esc(read)}</span>`, hit && `<span class="mono">${mark(lb, read)}</span>`)}${tr(L.expiry, ym(r.exp), hit && ym(w.exp))}</table></div>`}
  ${hit ? `<div class="card"><table><tr><th>${L.product.replace(/ \(.*/, '')}</th><td>${esc(w.product)}</td></tr><tr><th>${L.maker}</th><td>${esc(w.maker)}</td></tr><tr><th>${L.reason}</th><td>${esc(w.reason)}</td></tr><tr><th>${L.lab}</th><td>${esc(w.lab)}</td></tr><tr><th>${L.source}</th><td>CDSCO ${w.kind === 'spurious' ? 'Spurious' : 'NSQ'}, ${ym(w.month)}</td></tr></table></div>` : ''}
  <div class="row two"><button class="btn" id="say">${L.speak}</button>${hit ? `<button class="btn" id="keep">${L.aside}</button>` : `<button class="btn" id="type2">${L.type}</button>`}</div><div class="row"><button class="big" id="again" style="font-size:18px">${L.again}</button></div>`;
  $('#again').onclick = () => { last = null; go('scan'); }; $('#say').onclick = () => say(v); if ($('#type2')) $('#type2').onclick = openType;
  if (hit) $('#keep').onclick = e => { const g = log(); g.unshift({ at: new Date().toISOString(), verdict: v, batch: read, listed: w.batch, exp: r.exp, product: w.product, maker: w.maker, alert: w.month, reason: w.reason }); localStorage.log = JSON.stringify(g); e.target.textContent = L.added; e.target.disabled = true; drawLog(); };
  if (sound) { go('result'); say(v); navigator.vibrate?.(v === 'MATCH' ? [200, 90, 200] : 80); }
}
function say(v) { audio.src = `audio/${lang}_${v}.mp3`; audio.play().catch(() => { }); }
const log = () => JSON.parse(localStorage.log || '[]');
function drawLog() { const g = log(); $('#csv').hidden = !g.length; $('#logList').innerHTML = g.length ? g.map(x => `<div class="item"><b>${esc(x.product)}</b><span class="mono">${esc(x.batch)}</span><br>${L[x.verdict]}, ${new Date(x.at).toLocaleString('en-IN')}</div>`).join('') : `<p>${L.empty}</p>`; }
$('#csv').onclick = () => { const g = log(), k = Object.keys(g[0]), q = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [k.join(), ...g.map(r => k.map(c => q(r[c])).join())].join('\r\n')], { type: 'text/csv' })); a.download = 'set-aside-log.csv'; a.click(); };

let months = [];
function info() { if (rows.length) $('#ledInfo').textContent = L.info(rows.length.toLocaleString('en-IN'), ym(months[0]), ym(months.at(-1))); }
function setRows(l) { rows = l.rows; months = [...new Set(rows.map(r => r.month))].sort(); idx = index(rows); info();
  const m = {}; for (const r of rows) { if (/investigation|not mention|not appl/i.test(r.maker)) continue; const n = r.maker.replace(/^\W*(mfd\.?|mfg\.?|manufactured)?\s*(by)?[\s:.]*(m\/s\.?)?\s*/i, '').split(/,|\bplot\b|\bat\b|\bvill/i)[0].trim(), k = norm(n.replace(/private|pvt|limited|ltd|pharmaceuticals?|\(.*/ig, '')); if (k.length < 4) continue; (m[k] ??= { n, c: 0 }).c++; }
  $('#makers').innerHTML = Object.values(m).sort((a, b) => b.c - a.c).slice(0, 8).map(x => `<div class="item"><b>${esc(x.n)}</b>${x.c}</div>`).join(''); }
$('#q').oninput = e => { const s = e.target.value.trim().toLowerCase(), n = norm(s); $('#hits').innerHTML = s.length < 3 ? '' : rows.filter(r => n && norm(r.batch).includes(n) || (r.product + r.maker).toLowerCase().includes(s)).slice(0, 25).map(r => `<div class="item"><b>${esc(r.product)}</b><span class="mono">${esc(r.batch)}</span> ${ym(r.exp)}<br>${esc(r.maker.slice(0, 90))}</div>`).join(''); };
$('#upd').onclick = async () => { const n0 = rows.length; try { const l = await updateLedger(); setRows(l); $('#ledInfo').textContent += ' ' + (l.rows.length > n0 ? L.updN(l.rows.length - n0) : L.updOk); } catch { $('#ledInfo').textContent = L.updNo; } };

function openType() { $('#mB').value = $('#mE').value = $('#mP').value = ''; $('#dlg').returnValue = ''; $('#dlg').showModal(); }
$('#type').onclick = openType; $('#dlg').onclose = () => { if ($('#dlg').returnValue !== 'ok' || !norm($('#mB').value)) return; const t = performance.now(), r = verify(manual($('#mB').value, $('#mE').value, $('#mP').value), idx); last = { ...r, ms: 0 }; show(last, true); };
$('#snap').onclick = () => stream ? check($('#cam')) : camera();
$('#file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const b = await createImageBitmap(f); e.target.value = ''; check(b); };
$('#lang').onchange = e => { lang = localStorage.lang = e.target.value; paint(); }; document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.go)); addEventListener('online', net); addEventListener('offline', net);
for (let i = 1; i <= 5; i++) { const b = document.createElement('button'); b.innerHTML = `<img src="samples/pack${i}.jpg" alt="Test pack ${i}">`; b.onclick = () => ready && check(b.firstChild); $('#samples').append(b); }

paint(); go('scan');
if ('serviceWorker' in navigator) { const had = navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js'); navigator.serviceWorker.ready.then(() => { if (!had && !self.crossOriginIsolated && !sessionStorage.re) { sessionStorage.re = 1; setTimeout(() => location.reload(), 400); } }); }
setRows(await loadLedger()); await initOCR(); ready = true; snapLabel(); window.BS = { check, ready: true, get last() { return last; } };
if (navigator.permissions) navigator.permissions.query({ name: 'camera' }).then(p => p.state === 'granted' && camera()).catch(() => { });
