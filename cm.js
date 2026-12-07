// cm.js — a small, readable context-mixing compressor (bitwise, PAQ-style) for teaching.
// Models: order-0..4 and order-6 hashed contexts + a word model, each giving P(bit=1); a logistic
// mixer blends them (in the "stretch" domain), an APM/SSE stage refines, and a binary
// arithmetic coder turns probabilities into bits. Encoder and decoder run the identical
// model, so decoding reproduces the input exactly.
// Options (for experiments; the decoder must be given the same options as the encoder):
//   new Predictor({ models: [7 booleans, same order as MODEL_NAMES], mixer: "learned" | "average", sse: true | false })
// Omitting opts (or any field) gives the default: all models, learned mixer, SSE on.
"use strict";
// Probabilities are kept as doubles. "stretch" maps p -> ln(p/(1-p)) (log-odds), "squash" is its inverse.
// All arithmetic is deterministic IEEE-754, so encoder and decoder stay in lock-step.
const squash = (x) => 1 / (1 + Math.exp(-x));
const stretch = (p) => Math.log(p / (1 - p));
const clampP = (p) => Math.min(1 - 1 / 8192, Math.max(1 / 8192, p));

const MODEL_NAMES = ["order 0", "order 1", "order 2", "order 3", "order 4", "order 6", "word"];
const N = MODEL_NAMES.length;
const TBITS = 22, TSIZE = 1 << TBITS, TMASK = TSIZE - 1;
const APM_B = 24;  // SSE buckets across log-odds range [-8, 8]

class Predictor {
  constructor(opts) {
    opts = opts || {};
    const m = opts.models || [];
    this.on = [];                                       // indices of enabled models, in MODEL_NAMES order
    for (let i = 0; i < N; i++) if (m[i] !== false) this.on.push(i);
    this.enabled = MODEL_NAMES.map((_, i) => m[i] !== false);
    this.avg = opts.mixer === "average";               // "average": squash(mean stretch), nothing learned
    this.sse = opts.sse !== false;
    this.t = new Float32Array(TSIZE).fill(0.5);       // P(bit=1) per hashed context slot
    this.n = new Uint8Array(TSIZE);                    // observations per slot (sets adaptation rate)
    this.w = new Float64Array(N * 256).fill(0.3);      // mixer weights, one set per partial-byte state
    this.apm = new Float64Array(256 * (APM_B + 1));    // SSE table: previous byte x log-odds bucket
    for (let c = 0; c < 256; c++) for (let j = 0; j <= APM_B; j++) this.apm[c * (APM_B + 1) + j] = squash((j / APM_B) * 16 - 8);
    this.hist = []; this.c0 = 1; this.word = 0;
    this.base = new Uint32Array(N); this.idx = new Uint32Array(N); this.st = new Float64Array(N);
    this.pmix = 0.5; this.pfinal = 0.5; this.apmIdx = 0; this.apmW = 0; this.pr = 2048;
    this.newByte(); this.predict();
  }
  hash(a, b) { let h = Math.imul(a ^ 0x2545F491, 0x9E3779B1) ^ Math.imul(b + 0x7F4A7C15, 0x85EBCA77); h ^= h >>> 15; h = Math.imul(h, 0xC2B2AE3D); return (h ^ (h >>> 13)) >>> 0; }
  newByte() {
    const H = this.hist, L = H.length, b = (k) => (L >= k ? H[L - k] : 0);
    const o2 = b(1) | (b(2) << 8), o3 = o2 | (b(3) << 16), o4 = this.hash(o3, b(4));
    const ctx = [0, b(1), o2, o3, o4, this.hash(o4, b(5) | (b(6) << 8)), this.word];
    for (let i = 0; i < N; i++) this.base[i] = this.hash(ctx[i], i + 1);
  }
  predict() {
    const c0 = this.c0, on = this.on, K = on.length;
    for (let k = 0; k < K; k++) {
      const i = on[k];
      this.idx[i] = (this.base[i] ^ Math.imul(c0, 0x2F0B5A6D)) & TMASK;
      this.st[i] = stretch(clampP(this.t[this.idx[i]]));
    }
    const ws = c0 * N; let dot = 0;
    if (this.avg) { for (let k = 0; k < K; k++) dot += this.st[on[k]]; if (K) dot /= K; }
    else for (let k = 0; k < K; k++) dot += this.w[ws + on[k]] * this.st[on[k]];
    this.pmix = clampP(squash(dot));
    if (!this.sse) { this.pfinal = this.pmix; this.pr = Math.min(4095, Math.max(1, Math.round(this.pfinal * 4096))); return this.pr; }
    // SSE: re-estimate the mixed probability in the context of the previous byte
    let s = (stretch(this.pmix) + 8) / 16 * APM_B; s = Math.min(APM_B - 1e-9, Math.max(0, s));
    const lo = Math.floor(s), wt = s - lo, c1 = this.hist.length ? this.hist[this.hist.length - 1] : 0;
    this.apmIdx = c1 * (APM_B + 1) + lo; this.apmW = wt;
    const pa = this.apm[this.apmIdx] * (1 - wt) + this.apm[this.apmIdx + 1] * wt;
    this.pfinal = clampP((this.pmix + 3 * pa) / 4);
    this.pr = Math.min(4095, Math.max(1, Math.round(this.pfinal * 4096)));  // 12-bit for the coder
    return this.pr;
  }
  update(bit) {
    const err = bit - this.pmix, ws = this.c0 * N, on = this.on, K = on.length;
    if (!this.avg) for (let k = 0; k < K; k++) this.w[ws + on[k]] += 0.02 * err * this.st[on[k]];  // mixer: gradient of coding cost
    for (let k = 0; k < K; k++) {                                                     // counters: 1/n then floor rate
      const j = this.idx[on[k]], n = this.n[j];
      this.t[j] += (bit - this.t[j]) / (n + 1.5);
      if (n < 60) this.n[j] = n + 1;
    }
    if (this.sse) {
      const a = this.apmIdx, r = 0.02;
      this.apm[a] += (bit - this.apm[a]) * (1 - this.apmW) * r;
      this.apm[a + 1] += (bit - this.apm[a + 1]) * this.apmW * r;
    }
    this.c0 = (this.c0 << 1) | bit;
    if (this.c0 >= 256) {
      const ch = this.c0 & 255; this.hist.push(ch); this.c0 = 1;
      const isAlpha = (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch >= 128;
      this.word = isAlpha ? this.hash(this.word, ch | 32) : 0;
      this.newByte();
    }
    this.predict();
  }
  // Probability the model assigns to bit=1 at partial-byte state c0, without changing any state.
  pAt(c0) {
    const on = this.on, K = on.length; let dot = 0;
    for (let k = 0; k < K; k++) { const i = on[k], st = stretch(clampP(this.t[(this.base[i] ^ Math.imul(c0, 0x2F0B5A6D)) & TMASK])); dot += this.avg ? st : this.w[c0 * N + i] * st; }
    if (this.avg && K) dot /= K;
    const pmix = clampP(squash(dot));
    if (!this.sse) return pmix;
    let s = (stretch(pmix) + 8) / 16 * APM_B; s = Math.min(APM_B - 1e-9, Math.max(0, s));
    const lo = Math.floor(s), wt = s - lo, c1 = this.hist.length ? this.hist[this.hist.length - 1] : 0, a = c1 * (APM_B + 1) + lo;
    return clampP((pmix + 3 * (this.apm[a] * (1 - wt) + this.apm[a + 1] * wt)) / 4);
  }
  // Full distribution over the next byte (call only at a byte boundary). Returns Float64Array(256).
  nextByteDist() {
    const d = new Float64Array(256);
    const walk = (c0, p) => { if (c0 >= 256) { d[c0 & 255] = p; return; } if (p < 1e-7) return; const p1 = this.pAt(c0); walk(c0 * 2 + 1, p * p1); walk(c0 * 2, p * (1 - p1)); };
    walk(1, 1); return d;
  }
  inspect() {
    const ws = this.c0 * N;
    const K = this.on.length;
    return { models: MODEL_NAMES.map((name, i) => ({ name, on: this.enabled[i], p: this.enabled[i] ? squash(this.st[i]) : 0.5, w: !this.enabled[i] ? 0 : this.avg ? 1 / K : this.w[ws + i] })), mix: this.pmix, final: this.pfinal };
  }
}

// 32-bit binary arithmetic coder (carryless, as in lpaq)
class Encoder { constructor() { this.x1 = 0; this.x2 = 0xffffffff; this.out = []; }
  encode(bit, p12) { const xmid = this.x1 + Math.floor((this.x2 - this.x1) / 4096) * p12 + Math.floor((((this.x2 - this.x1) % 4096) * p12) / 4096);
    if (bit) this.x2 = xmid; else this.x1 = xmid + 1;
    while (((this.x1 ^ this.x2) & 0xff000000) === 0) { this.out.push(this.x2 >>> 24); this.x1 = (this.x1 << 8) >>> 0; this.x2 = ((this.x2 << 8) | 255) >>> 0; } }
  finish() { this.out.push(this.x1 >>> 24, (this.x1 >>> 16) & 255, (this.x1 >>> 8) & 255, this.x1 & 255); return Uint8Array.from(this.out); } }
class Decoder { constructor(buf) { this.b = buf; this.i = 0; this.x1 = 0; this.x2 = 0xffffffff; this.x = 0; for (let k = 0; k < 4; k++) this.x = ((this.x << 8) | this.next()) >>> 0; }
  next() { return this.i < this.b.length ? this.b[this.i++] : 0; }
  decode(p12) { const xmid = this.x1 + Math.floor((this.x2 - this.x1) / 4096) * p12 + Math.floor((((this.x2 - this.x1) % 4096) * p12) / 4096);
    const bit = this.x <= xmid ? 1 : 0; if (bit) this.x2 = xmid; else this.x1 = xmid + 1;
    while (((this.x1 ^ this.x2) & 0xff000000) === 0) { this.x1 = (this.x1 << 8) >>> 0; this.x2 = ((this.x2 << 8) | 255) >>> 0; this.x = ((this.x << 8) | this.next()) >>> 0; }
    return bit; } }

// compress: 4-byte length header + arithmetic-coded body. Optional per-byte callback gets cost in bits.
function compress(bytes, onByte, opts) {
  if (onByte && typeof onByte === "object") { opts = onByte; onByte = null; }
  const P = new Predictor(opts), E = new Encoder();
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i]; let bits = 0;
    for (let k = 7; k >= 0; k--) { const bit = (c >> k) & 1, p = P.pr; bits -= Math.log2(bit ? p / 4096 : 1 - p / 4096); E.encode(bit, p); P.update(bit); }
    if (onByte) onByte(i, bits, P);
  }
  const body = E.finish(), n = bytes.length, out = new Uint8Array(4 + body.length);
  out.set([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]); out.set(body, 4); return out;
}
function decompress(buf, opts) {
  const n = ((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0;
  const P = new Predictor(opts), D = new Decoder(buf.subarray(4)), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let c = 0; for (let k = 0; k < 8; k++) { const bit = D.decode(P.pr); P.update(bit); c = (c << 1) | bit; } out[i] = c; }
  return out;
}
const api = { Predictor, Encoder, Decoder, compress, decompress, MODEL_NAMES, squash, stretch };
if (typeof module !== "undefined") module.exports = api; else globalThis.CM = api;
