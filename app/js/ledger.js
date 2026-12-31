// The alert ledger lives in IndexedDB. The base file loads once; after that only new monthly deltas are fetched.
const db = () => new Promise((ok, no) => { const r = indexedDB.open('batchsaathi', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const q = f(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
const sha1 = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].map(x => x.toString(16).padStart(2, '0')).join('');
async function part(p) { const b = await (await fetch('ledger/' + p.file)).arrayBuffer(); if (await sha1(b) !== p.sha1) throw Error('checksum ' + p.file); return JSON.parse(new TextDecoder().decode(b)); }
export async function updateLedger() {
  const m = await (await fetch('ledger/manifest.json?fresh=' + Date.now(), { cache: 'no-store' })).json(); let l = await kv('readonly', s => s.get('ledger'));
  if (!l || l.base !== m.base.sha1) l = { base: m.base.sha1, deltas: [], rows: await part(m.base) };
  for (const d of m.deltas) if (!l.deltas.includes(d.sha1)) { const add = await part(d), ids = new Set(add.map(r => r.id)); l.rows = l.rows.filter(r => !ids.has(r.id)).concat(add); l.deltas.push(d.sha1); }
  await kv('readwrite', s => s.put(l, 'ledger')); return l;
}
export async function loadLedger() { try { return await updateLedger(); } catch (e) { const l = await kv('readonly', s => s.get('ledger')); if (l) return l; throw e; } }
