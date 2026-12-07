// test-lab.js — (1) roundtrip tests of cm.js with option sets, (2) headless browser test of docs/lab.html.
// Usage: nice -n 19 taskset -c 0,1 node test-lab.js
const CM = require("./cm.js"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright-core");
let ok = true;
const fail = (m) => { ok = false; console.log("FAIL:", m); };
// ---- 1. option-set roundtrips ----
const M = (k) => CM.MODEL_NAMES.map((_, i) => i < k);
const sets = [undefined, {}, { models: M(1), mixer: "average", sse: false }, { models: M(4), mixer: "learned", sse: false },
  { models: [false, false, false, true, false, true, true], mixer: "average", sse: true }, { models: M(7), mixer: "average", sse: false },
  { models: [false, false, false, false, false, false, true], mixer: "learned", sse: true }];
const e1m = fs.existsSync(".cache/e1m") ? new Uint8Array(fs.readFileSync(".cache/e1m")).subarray(0, 60000) : null;
const inputs = [new Uint8Array(0), new Uint8Array([0]), new Uint8Array(1000).fill(255), Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) & 255),
  new TextEncoder().encode("abracadabra ".repeat(300))].concat(e1m ? [e1m] : []);
for (const o of sets) for (const s of inputs) {
  const c = CM.compress(s, o), d = CM.decompress(c, o);
  if (!(d.length === s.length && d.every((v, i) => v === s[i]))) fail(`roundtrip opts=${JSON.stringify(o)} len=${s.length}`);
}
if (e1m) {
  const a = CM.compress(e1m).length, b = CM.compress(e1m, { models: M(7), mixer: "learned", sse: true }).length;
  if (a !== b) fail("explicit default opts differ from no opts");
  const sizes = sets.map((o) => CM.compress(e1m, o).length); console.log("60 KB sizes per option set:", sizes.join(" "));
  // wrong options at the decoder must not silently succeed
  const c = CM.compress(e1m, sets[2]), d = CM.decompress(c, sets[3]);
  if (d.every((v, i) => v === e1m[i])) fail("decoding with different opts unexpectedly matched");
}
console.log("node roundtrips:", ok ? "OK" : "FAILED");
// ---- 2. browser ----
const outDir = path.join(__dirname, ".cache"); fs.mkdirSync(outDir, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  for (const [w, scheme, hash] of [[1280, "light", ""], [400, "dark", ""], [400, "light", "#embed"], [900, "dark", "#embed"]]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("request", (r) => { const u = r.url(); if (!u.startsWith("file:") && !u.includes("fonts.googleapis.com") && !u.includes("fonts.gstatic.com")) errs.push("unexpected request " + u); });
    await p.goto("file://" + path.join(__dirname, "docs/lab.html") + hash);
    await p.waitForFunction(() => /match|failed/.test(document.getElementById("verify").textContent), null, { timeout: 30000 });
    const bpc = async () => parseFloat(await p.textContent("#stats .stat b"));
    const full = await bpc();
    await p.click('[data-preset="o0"]'); const o0 = await bpc();
    await p.click('[data-preset="avg"]'); const avg = await bpc();
    await p.click('input[name=mixer][value=learned]', { force: true }); const learned = await bpc();
    // keyboard: focus SSE checkbox and toggle with Space
    await p.focus("#sse"); await p.keyboard.press("Space"); const sse = await bpc();
    if (!(await p.isChecked("#sse"))) { /* now SSE on */ }
    await p.click('[data-preset="full"]'); const full2 = await bpc();
    // cannot turn off every model
    await p.click('[data-preset="o0"]'); await p.click('#models label:first-child'); const stillOn = await p.isChecked('#models input[data-m="0"]');
    const msg = await p.textContent("#msg");
    await p.click('[data-preset="full"]');
    // inspector via click + arrow
    await p.click('.heat span[data-i="40"]'); await p.keyboard.press("ArrowRight");
    const insp = (await p.textContent("#insp")).replace(/\s+/g, " ");
    // ladder on text
    let ladderMsg = "";
    if (!hash) { await p.click("#ladderYou"); await p.waitForFunction(() => /Done/.test(document.getElementById("ladderYouMsg").textContent), null, { timeout: 30000 }); ladderMsg = await p.textContent("#ladderYouMsg"); }
    const you = !hash ? await p.$$eval(".chart .b.you", (els) => els.map((e) => e.title.replace(/[^0-9.]/g, ""))) : [];
    // paste own text
    if (!hash || w === 900) { await p.evaluate(() => { document.getElementById("textbox").open = true; }); await p.fill("#src", "hello hello hello world, hello again"); await p.waitForTimeout(900); }
    const after = await p.textContent("#verify");
    if (!hash || w === 900) { await p.click('[data-sample="austen"]'); await p.waitForTimeout(300); if (!hash) { await p.click('#ladderYou'); await p.waitForFunction(() => /Done/.test(document.getElementById('ladderYouMsg').textContent), null, { timeout: 30000 }); } }
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const verify = await p.textContent("#verify");
    const navVisible = await p.isVisible("nav.site"), chartVisible = await p.isVisible("#chart"), credit = await p.isVisible(".embedfoot");
    const tag = `lab-${w}-${scheme}${hash ? "-embed" : ""}`;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${outDir}/${tag}.png`, fullPage: true });
    console.log(tag, { full, o0, avg, learned, sseOn: sse, full2, stillOn, msg, insp: insp.slice(0, 120), ladderMsg, you: you.join(" "), after: after.slice(0, 60), overflow, navVisible, chartVisible, credit, errs });
    if (errs.length) fail(tag + " errors " + errs.join("; "));
    if (overflow) fail(tag + " horizontal overflow");
    if (!/match/.test(verify) || !/match/.test(after)) fail(tag + " verify");
    if (!(o0 > avg && avg > learned && full2 === full)) fail(tag + " unexpected bpc ordering");
    if (!stillOn) fail(tag + " last model could be switched off");
    if (hash ? (navVisible || chartVisible || !credit) : (!navVisible || !chartVisible || credit)) fail(tag + " embed visibility");
  }
  await b.close();
  console.log(ok ? "ALL OK" : "FAILURES"); process.exit(ok ? 0 : 1);
})();
