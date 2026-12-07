const CM = require("./cm.js"), fs = require("fs"), zlib = require("zlib");
const files = process.argv.slice(2);
let ok = true;
for (const f of files) {
  const buf = new Uint8Array(fs.readFileSync(f)); const t0 = Date.now();
  const c = CM.compress(buf); const t1 = Date.now(); const d = CM.decompress(c); const t2 = Date.now();
  const same = d.length === buf.length && d.every((v, i) => v === buf[i]); ok &&= same;
  const gz = zlib.gzipSync(buf, { level: 9 }).length;
  console.log(`${f}: ${buf.length} -> ${c.length} (${(8 * c.length / buf.length).toFixed(3)} bpc), gzip-9 ${gz} (${(8*gz/buf.length).toFixed(3)} bpc), roundtrip ${same ? "OK" : "FAIL"}, enc ${t1-t0}ms dec ${t2-t1}ms`);
}
// edge cases
for (const s of [new Uint8Array(0), new Uint8Array([0]), new Uint8Array(1000).fill(255), Uint8Array.from({length: 5000}, (_, i) => (i * 7919) & 255)]) {
  const d = CM.decompress(CM.compress(s)); const same = d.length === s.length && d.every((v, i) => v === s[i]); ok &&= same;
  if (!same) console.log("EDGE FAIL len", s.length);
}
console.log(ok ? "ALL OK" : "FAILURES"); process.exit(ok ? 0 : 1);
