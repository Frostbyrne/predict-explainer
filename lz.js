// lz.js — per-byte cost attribution for an LZ77 + entropy-coded parse, the way gzip/DEFLATE works.
// Greedy-with-lazy-evaluation parse over a 32 KB window (min match 3, max 258), like zlib.
// Costs: literals pay an adaptive order-0 code length; a match pays a length code + distance code
// (DEFLATE's code structure: ~log2 of the symbol plus extra bits), spread evenly over the bytes it covers.
// This is an estimate of where gzip spends bits, calibrated against real gzip -9 sizes (see README).
"use strict";
function lzCosts(bytes) {
  const n = bytes.length, cost = new Float64Array(n), kind = new Uint8Array(n), mstart = new Int32Array(n), mlen = new Int32Array(n), mdist = new Int32Array(n); // kind: 0 literal, 1 match start, 2 match body
  const WIN = 32768, HBITS = 15, head = new Int32Array(1 << HBITS).fill(-1), prev = new Int32Array(n).fill(-1);
  const lit = new Float64Array(256).fill(0.5); let litTot = 128;
  const lenF = new Float64Array(32).fill(0.5), distF = new Float64Array(32).fill(0.5); let lenTot = 16, distTot = 16, matchF = 1, litF = 1;
  const h3 = (i) => ((bytes[i] << 10) ^ (bytes[i + 1] << 5) ^ bytes[i + 2]) & ((1 << HBITS) - 1);
  const insert = (i) => { if (i + 2 < n) { const h = h3(i); prev[i] = head[h]; head[h] = i; } };
  const find = (i) => {
    let best = 0, bd = 0; if (i + 2 >= n) return [0, 0];
    let j = head[h3(i)], chain = 0; const max = Math.min(258, n - i);
    while (j >= 0 && i - j <= WIN && chain++ < 256) {
      if (bytes[j + best] === bytes[i + best]) { let l = 0; while (l < max && bytes[j + l] === bytes[i + l]) l++; if (l > best) { best = l; bd = i - j; if (l === max) break; } }
      j = prev[j];
    }
    return best >= 3 ? [best, bd] : [0, 0];
  };
  const lg = Math.log2, cls = (v) => (v < 1 ? 0 : Math.floor(lg(v)));
  let i = 0;
  while (i < n) {
    let [len, dist] = find(i);
    if (len && len < 32 && i + 1 < n) { insert(i); const [l2] = find(i + 1); if (l2 > len) { len = 0; } }
    else insert(i);
    if (!len) {
      const b = bytes[i]; const flag = -lg(litF / (litF + matchF));
      cost[i] = flag - lg(lit[b] / litTot); kind[i] = 0; lit[b]++; litTot++; litF++; i++; continue;
    }
    const lc = cls(len - 3), dc = cls(dist);
    const c = -lg(matchF / (litF + matchF)) - lg(lenF[lc] / lenTot) + Math.max(0, lc - 1) - lg(distF[dc] / distTot) + Math.max(0, dc - 1);
    lenF[lc]++; lenTot++; distF[dc]++; distTot++; matchF++;
    for (let k = 0; k < len; k++) { cost[i + k] = c / len; kind[i + k] = k ? 2 : 1; mstart[i + k] = i; mlen[i + k] = len; mdist[i + k] = dist; if (k) insert(i + k); }
    i += len;
  }
  return { cost, kind, mstart, mlen, mdist };
}
if (typeof module !== "undefined") module.exports = { lzCosts }; else globalThis.LZ = { lzCosts };
