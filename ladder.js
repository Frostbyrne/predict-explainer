// ladder.js — measure how much each component of cm.js contributes, on the first 1 MB of enwik8.
// Usage: nice -n 19 taskset -c 0,1 node ladder.js [.cache/e1m]   (single-threaded; writes ladder.json)
// Each rung is a full compression run (output size includes the 4-byte length header).
"use strict";
const CM = require("./cm.js"), fs = require("fs");
const file = process.argv[2] || ".cache/e1m";
const buf = new Uint8Array(fs.readFileSync(file));
const M = (k) => CM.MODEL_NAMES.map((_, i) => i < k);   // first k models enabled
const rungs = [
  { label: "order 0 only", models: M(1), mixer: "average", sse: false },
  { label: "+ order 1", models: M(2), mixer: "average", sse: false },
  { label: "+ order 2", models: M(3), mixer: "average", sse: false },
  { label: "+ order 3", models: M(4), mixer: "average", sse: false },
  { label: "+ order 4", models: M(5), mixer: "average", sse: false },
  { label: "+ order 6", models: M(6), mixer: "average", sse: false },
  { label: "+ word", models: M(7), mixer: "average", sse: false },
  { label: "learned mixer", models: M(7), mixer: "learned", sse: false },
  { label: "+ SSE (full default)", models: M(7), mixer: "learned", sse: true },
];
const out = { file: "first 1,000,000 bytes of enwik8", input_bytes: buf.length, measured: new Date().toISOString().slice(0, 10), rungs: [] };
for (const r of rungs) {
  const t0 = Date.now();
  const opts = { models: r.models, mixer: r.mixer, sse: r.sse };
  const c = CM.compress(buf, opts);
  const row = { ...r, bytes: c.length, bpc: +(8 * c.length / buf.length).toFixed(4) };
  out.rungs.push(row);
  console.log(`${r.label.padEnd(24)} ${String(c.length).padStart(8)} B  ${row.bpc.toFixed(3)} bpc  (${Date.now() - t0} ms)`);
}
// sanity: the last rung is the default configuration and must match a no-options run
const def = CM.compress(buf).length;
out.default_bytes = def;
if (def !== out.rungs[out.rungs.length - 1].bytes) { console.error("MISMATCH with default", def); process.exit(1); }
fs.writeFileSync("ladder.json", JSON.stringify(out, null, 1) + "\n");
console.log("wrote ladder.json; default =", def);
