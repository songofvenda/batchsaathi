// Scores the packs with the app's own matcher. node eval/score.mjs dev   -> sets TAU;  node eval/score.mjs test -> reports
import fs from 'node:fs'; import { fields, index, verify, lookup, TAU } from '../app/js/match.js';
const J = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8')), man = J('../app/ledger/manifest.json');
const rows = [man.base, ...man.deltas].flatMap(f => J('../app/ledger/' + f.file)), idx = index(rows), split = process.argv[2], S = J('packs.json')[split], O = J(`ocr_${split}.json`);
const R = S.map((s, i) => { if (!O[i]) return null; const f = fields(O[i].lines), v = verify(f, idx, TAU), a = v.best ? v : verify(f, idx, -99), l = lookup(f, idx);
  const mine = a.best && (a.best.row.id === s.id || a.best.exact); return { ...s, v: v.verdict, score: a.best ? a.best.score + (a.best.exact ? 50 : 0) : -99, right: s.id ? a.best?.row.id === s.id : null, l: l.score, lright: l.row?.id === s.id, f, best: v.best }; }).filter(Boolean);
const by = t => R.filter(r => r.truth === t), pc = (a, b) => `${a}/${b} (${(100 * a / Math.max(b, 1)).toFixed(1)}%)`, cnt = (A, ...v) => A.filter(r => v.includes(r.v)).length;
const Y = by('listed'), N = by('not'), Z = by('sister'), at1 = (k, rk) => { const n = N.map(r => r[k]).sort((a, b) => b - a), t = n[Math.floor(N.length * .01)]; return { t, rec: Y.filter(r => r[k] > t && r[rk]).length }; };
const cs = at1('score', 'right'), rl = at1('l', 'lright');
const out = { split, listed: Y.length, non_listed: N.length, tau: TAU, flagged_listed: pc(cnt(Y, 'MATCH', 'NEAR'), Y.length), match: pc(cnt(Y, 'MATCH'), Y.length), near: pc(cnt(Y, 'NEAR'), Y.length), missed_as_NOT_LISTED: pc(cnt(Y, 'NOT_LISTED'), Y.length), asked_to_rescan: pc(cnt(Y, 'UNREAD'), Y.length),
  false_alerts: pc(cnt(N, 'MATCH', 'NEAR'), N.length), false_MATCH: pc(cnt(N, 'MATCH'), N.length), recall_at_1pct_closed_set: pc(cs.rec, Y.length), threshold_at_1pct: +cs.t.toFixed(2), recall_at_1pct_batch_lookup_baseline: pc(rl.rec, Y.length) };
if (Z.length) out.sister = { n: Z.length, MATCH: cnt(Z, 'MATCH'), NEAR: cnt(Z, 'NEAR'), NOT_LISTED: cnt(Z, 'NOT_LISTED'), UNREAD: cnt(Z, 'UNREAD') };
console.log(JSON.stringify(out, null, 1)); console.log('top non-listed scores', N.map(r => +r.score.toFixed(1)).sort((a, b) => b - a).slice(0, 8).join(), '| lowest listed', Y.filter(r => r.right).map(r => +(r.score % 50).toFixed(1)).sort((a, b) => a - b).slice(0, 10).join());
if (process.argv[3]) for (const r of R) if (r.truth === 'listed' && !['MATCH', 'NEAR'].includes(r.v) || r.truth === 'not' && ['MATCH', 'NEAR'].includes(r.v)) console.log(r.truth, r.v, r.batch, r.exp, r.score.toFixed(1), '| cands', r.f.cands.slice(0, 4).map(c => c.s + (c.lab ? '*' : '')).join(','), r.f.exp, r.best && [r.best.row.batch, r.best.score.toFixed(1), r.best.prod, r.best.maker, r.best.d]);
else fs.writeFileSync(new URL(`result_${split}.json`, import.meta.url), JSON.stringify(out, null, 1));
