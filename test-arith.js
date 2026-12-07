// Headless test for docs/arith.html: light 1280, dark 400, embed; steps, decodes, checks errors and overflow.
const { chromium } = require("playwright-core");
const fs = require("fs");
const OUT = __dirname + "/.cache/";
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (cond, msg) => { if (!cond) { failed++; console.log("  FAIL:", msg); } };
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  for (const [w, scheme, hash, motion] of [[1280, "light", "", "no-preference"], [400, "dark", "", "reduce"], [900, "light", "#embed", "no-preference"], [400, "light", "#embed", "reduce"]]) {
    const tag = `arith-${w}-${scheme}${hash ? "-embed" : ""}`;
    const p = await b.newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: motion });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("request", (r) => { if (!/^(file:|data:|https:\/\/fonts\.(googleapis|gstatic)\.com)/.test(r.url())) errs.push("unexpected request " + r.url()); });
    await p.goto("file://" + __dirname + "/docs/arith.html" + hash);
    await p.waitForSelector("#chips .chip");
    // exact round trip for every model and several messages, including the maximum length
    const rt = await p.evaluate(() => {
      const A = window.ARITH, res = [];
      for (const m of ["abracadabra", "to be or not to be", "zzzzzzzzzzzzzzzzzzzzzzzz", "qjxz qjxz qjxz qjxz qjxz", "a", "aaaa", " "]) for (const mdl of ["ad", "en"]) {
        const syms = [...m].map((c) => "abcdefghijklmnopqrstuvwxyz ".indexOf(c));
        const r = A.encode(syms, mdl), d = A.decode(r.m, r.k, syms.length, mdl);
        const ok = d.map((x) => x.s).join(",") === syms.join(",");
        const ci = Math.ceil(r.info - 1e-9);
        res.push({ m, mdl, k: r.k, info: +r.info.toFixed(3), ok, bound: r.k >= ci && r.k <= ci + 1 });
      }
      return res;
    });
    if (w === 1280) console.table(rt);
    for (const r of rt) { check(r.ok, `round trip ${r.m} ${r.mdl}`); check(r.bound, `length bound ${r.m} ${r.mdl}: k=${r.k} info=${r.info}`); }

    if (!hash) await p.screenshot({ path: OUT + tag + "-top.png" });
    // step with buttons and keyboard
    await p.click("#next"); await p.click("#next"); await p.waitForTimeout(450);
    await p.locator("#first").focus(); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(450);
    let st = await p.evaluate(() => window.ARITH.state());
    check(st.pos === 3, "pos after 2 clicks + ArrowRight should be 3, got " + st.pos);
    await p.locator("#viz").scrollIntoViewIfNeeded();
    await p.screenshot({ path: OUT + tag + "-step3.png" });
    // toggle English model at step 3
    await p.click("#m-en"); await p.waitForTimeout(100);
    const enInfo = await p.textContent("#stepinfo");
    check(/124699/.test(enInfo), "English model step info should mention total 124699");
    await p.click("#m-ad");
    // play to end
    await p.keyboard.press("Home"); await p.click("#play"); await p.waitForTimeout(1400);
    st = await p.evaluate(() => window.ARITH.state()); check(st.pos >= 1, "play should advance");
    await p.click("#play"); // pause
    await p.locator("#next").focus(); await p.keyboard.press("End");
    st = await p.evaluate(() => window.ARITH.state()); check(st.pos === 11, "End should go to 11, got " + st.pos);
    const result = (await p.textContent("#result")).replace(/\s+/g, " ");
    check(/11 symbols → 47 bits/.test(result), "abracadabra adaptive should give 47 bits: " + result.slice(0, 80));
    await p.locator("#result").scrollIntoViewIfNeeded();
    await p.screenshot({ path: OUT + tag + "-result.png", fullPage: false });
    // decode
    await p.click("#godec");
    for (let i = 0; i < 11; i++) await p.click("#next");
    await p.waitForTimeout(450);
    const dinfo = await p.textContent("#stepinfo");
    check(/All 11 symbols recovered/.test(dinfo), "decode should verify: " + dinfo.slice(0, 120));
    await p.locator("#viz").scrollIntoViewIfNeeded();
    await p.screenshot({ path: OUT + tag + "-decoded.png" });
    // max length message via typing, English model, invalid chars stripped
    await p.fill("#msg", "Hello, World! the end is near");
    const v = await p.evaluate(() => window.ARITH.state().msg);
    check(v === "hello world the end is", "sanitised message: " + JSON.stringify(v));
    await p.click("#m-en"); await p.click("#p-enc");
    await p.locator("#next").focus(); await p.keyboard.press("End");
    const r2 = (await p.textContent("#result")).replace(/\s+/g, " ");
    await p.click("#p-dec"); await p.locator("#next").focus(); await p.keyboard.press("End");
    check(/recovered/.test(await p.textContent("#stepinfo")), "long message English decode");
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check(!overflow, "horizontal overflow");
    const hiddenProse = await p.evaluate(() => getComputedStyle(document.querySelector("header")).display === "none" && getComputedStyle(document.querySelector(".topnav")).display === "none");
    if (hash) check(hiddenProse, "embed should hide header and nav");
    await p.screenshot({ path: OUT + tag + "-long.png", fullPage: true });
    check(errs.length === 0, "errors: " + errs.join(" | "));
    console.log(tag, "| overflow:", overflow, "| long result:", r2.slice(0, 70), "| errors:", errs.length);
    await p.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
})();
