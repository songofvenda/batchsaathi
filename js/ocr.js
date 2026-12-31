// On-device text reading: PP-OCRv4 detector + recogniser through ONNX Runtime Web (WASM). Nothing leaves the phone.
let det, rec, keys;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export async function initOCR(base = '') {
  if (rec) return;
  ort.env.wasm.wasmPaths = new URL(base + 'vendor/', location.href).href;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(self.THREADS || 4, navigator.hardwareConcurrency || 2) : 1;
  ort.env.wasm.proxy = !self.NOPROXY;          // run the models in a worker, so the page never freezes
  const buf = async f => new Uint8Array(await (await fetch(base + 'models/' + f)).arrayBuffer());
  const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const [d, r, k] = await Promise.all([buf('det.onnx'), buf('rec.onnx'), fetch(base + 'models/keys.txt').then(r => r.text())]);
  det = await ort.InferenceSession.create(d, o);
  rec = await ort.InferenceSession.create(r, o);
  keys = ['', ...k.replace(/\r/g, '').replace(/\n$/, '').split('\n'), ' '];
}

function tensor(canvas, mean, std) {
  const { width: w, height: h } = canvas, px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const n = w * h, a = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) a[c * n + i] = (px[i * 4 + 2 - c] / 255 - mean[c]) / std[c]; // BGR
  return new ort.Tensor('float32', a, [1, 3, h, w]);
}

function hull(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = q => { const r = []; for (const v of q) { while (r.length > 1 && x(r[r.length - 2], r[r.length - 1], v) <= 0) r.pop(); r.push(v); } r.pop(); return r; };
  return half(p).concat(half(p.slice().reverse()));
}
function minRect(pts) {
  const h = hull(pts); let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(t), s = Math.sin(t);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of h) { const u = x * c + y * s, v = -x * s + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const w = x1 - x0 + 1, k = y1 - y0 + 1;
    if (!best || w * k < best.w * best.h) { const u = (x0 + x1) / 2, v = (y0 + y1) / 2; best = { cx: u * c - v * s, cy: u * s + v * c, w, h: k, t }; }
  }
  if (!best) return null;
  while (best.t > Math.PI / 4) { best.t -= Math.PI / 2; [best.w, best.h] = [best.h, best.w]; }
  while (best.t < -Math.PI / 4) { best.t += Math.PI / 2; [best.w, best.h] = [best.h, best.w]; }
  return best;
}

async function detect(src, side) {
  const k = Math.min(1, side / Math.max(src.width, src.height)), r = v => Math.max(32, Math.round(v * k / 32) * 32);
  const c = mk(r(src.width), r(src.height)); c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height);
  const t0 = performance.now(); const out = await det.run({ [det.inputNames[0]]: tensor(c, [.485, .456, .406], [.229, .224, .225]) });
  (self.T ??= {}).det = Math.round(performance.now() - t0);
  const p = out[det.outputNames[0]].data, W = c.width, H = c.height, seen = new Uint8Array(W * H), boxes = [], sx = src.width / W, sy = src.height / H;
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || p[i] < .3) continue;
    const st = [i], pts = []; seen[i] = 1; let sum = 0, n = 0;
    while (st.length) {
      const j = st.pop(), x = j % W, y = (j / W) | 0; sum += p[j]; n++;
      let edge = false;
      for (const [q, ok] of [[j - 1, x > 0], [j + 1, x < W - 1], [j - W, y > 0], [j + W, y < H - 1]]) {
        if (!ok || p[q] < .3) { edge = true; continue; }
        if (!seen[q]) { seen[q] = 1; st.push(q); }
      }
      if (edge) pts.push([x, y]);
    }
    if (n < 12 || sum / n < .5) continue;
    const b = minRect(pts); if (!b || Math.min(b.w, b.h) < 3) continue;
    const d = b.w * b.h * 1.7 / (2 * (b.w + b.h));
    boxes.push({ cx: b.cx * sx, cy: b.cy * sy, w: (b.w + 2 * d) * sx, h: (b.h + 2 * d) * sy, t: b.t });
  }
  return boxes;
}

async function recognise(src, b) {
  const w = Math.max(24, Math.min(b.w > b.h * 12 ? 480 : 640, Math.round(b.w / b.h * 48))), c = mk(w, 48), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.translate(w / 2, 24); g.scale(w / b.w, 48 / b.h); g.rotate(-b.t); g.translate(-b.cx, -b.cy); g.drawImage(src, 0, 0);
  const o = (await rec.run({ [rec.inputNames[0]]: tensor(c, [.5, .5, .5], [.5, .5, .5]) }))[rec.outputNames[0]], [, T, K] = o.dims, a = o.data;
  let text = '', last = 0, conf = 0, n = 0;
  for (let t = 0; t < T; t++) {
    let m = 0, v = -1; for (let k = 0; k < K; k++) { const x = a[t * K + k]; if (x > v) { v = x; m = k; } }
    if (m && m !== last) { text += keys[m] ?? ''; conf += v; n++; }
    last = m;
  }
  return { text: text.trim(), conf: n ? conf / n : 0 };
}

export function toCanvas(img, max = 1600) {
  const w = img.videoWidth || img.naturalWidth || img.width, h = img.videoHeight || img.naturalHeight || img.height, k = Math.min(1, max / Math.max(w, h));
  const c = mk(Math.round(w * k), Math.round(h * k)); c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height); return c;
}
export function rotate(src, q) {
  const c = q % 2 ? mk(src.height, src.width) : mk(src.width, src.height), g = c.getContext('2d', { willReadFrequently: true });
  g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 2); g.drawImage(src, -src.width / 2, -src.height / 2); return c;
}
/** canvas -> [{text, conf, x, y, w, h}] in reading order */
export async function readText(src, side = 800) {
  const lines = [];
  for (const b of await detect(src, side)) {
    if (b.h > b.w * 1.6) { lines.push({ text: '', conf: 0, tall: true, x: b.cx, y: b.cy, w: b.w, h: b.h }); continue; }
    const r = await recognise(src, b);
    if (r.text && r.conf > .5) lines.push({ ...r, x: b.cx - b.w / 2, y: b.cy, w: b.w, h: b.h });
  }
  return lines.sort((a, b) => Math.abs(a.y - b.y) < Math.min(a.h, b.h) * .5 ? a.x - b.x : a.y - b.y);
}
