// Headless check for docs/lessons.html: 1280 light, 400 dark, #embed; calculator, answer keys, copy buttons.
const { chromium } = require("playwright-core");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exitCode = 1; } };
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const url = "file://" + __dirname + "/docs/lessons.html";
  for (const [w, scheme, hash] of [[1280, "light", ""], [400, "dark", ""], [400, "light", "#embed"], [900, "dark", "#embed"]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/fonts\.(googleapis|gstatic)\.com/.test(m.text() + " " + (m.location().url || "")) && errs.push(m.text()));
    const net = []; p.on("request", (r) => { const u = r.url(); if (!u.startsWith("file:") && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) net.push(u); });
    await p.goto(url + hash);
    const tag = `${w}-${scheme}${hash ? "-embed" : ""}`;
    // calculator
    assert((await p.textContent("#pbits")) === "3 bits", tag + " default 1/8 -> 3 bits");
    assert((await p.textContent("#mbits")) === "5 bits", tag + " default message -> 5 bits");
    assert((await p.textContent("#mwidth")).startsWith("1/32"), tag + " width 1/32");
    const cases = [["1/2", "1 bit"], ["0.125", "3 bits"], ["12.5%", "3 bits"], ["0.9", "0.152 bits"], ["0.99", "0.0145 bits"], ["1/26", "4.700 bits"], ["1", "0 bits"], ["0", "∞ bits"], ["4/27", "2.755 bits"]];
    for (const [inp, want] of cases) { await p.fill("#pin", inp); const got = await p.textContent("#pbits"); assert(got === want, `${tag} p=${inp}: ${got} != ${want}`); }
    await p.fill("#pin", "2"); assert((await p.textContent("#perr")).includes("more than 1"), tag + " >1 error");
    assert((await p.getAttribute("#pin", "aria-invalid")) === "true", tag + " aria-invalid");
    await p.fill("#pin", "abc"); assert((await p.textContent("#perr")).length > 0, tag + " junk error");
    await p.click('button[data-p="1/1024"]'); assert((await p.textContent("#pbits")) === "10 bits", tag + " chip 1/1024");
    await p.fill("#min", "2/3, 2/3, 1/3"); assert((await p.textContent("#mbits")) === "2.755 bits", tag + " AAB 2/3 model");
    assert((await p.textContent("#mwidth")).startsWith("4/27"), tag + " width 4/27");
    await p.fill("#min", "1/2 1/2 1/4"); assert((await p.textContent("#mbits")) === "4 bits", tag + " AAB");
    // keyboard: tab into calculator input
    await p.focus("#pin"); await p.keyboard.press("Tab"); const f = await p.evaluate(() => document.activeElement.dataset.p);
    assert(f === "1/2", tag + " tab order to example buttons");
    await p.fill("#pin", "1/8"); await p.fill("#min", "1/4, 1/2, 1/4");
    if (!hash) {
      assert(await p.isVisible("nav.top"), tag + " nav visible");
      await p.check("#showkeys"); const open = await p.$$eval("details.key", (d) => d.every((x) => x.open)); assert(open, tag + " keys open");
      await p.uncheck("#showkeys"); const closed = await p.$$eval("details.key", (d) => d.every((x) => !x.open)); assert(closed, tag + " keys closed");
      await p.click("details.key summary"); assert(await p.$eval("details.key", (d) => d.open), tag + " summary click opens");
      await p.click('button[data-copy="e3"]'); await p.waitForTimeout(100);
      assert((await p.textContent("#copied")).length > 0, tag + " copy status");
      const snips = await p.$$eval("pre[id^=e]", (a) => a.map((x) => x.textContent));
      assert(snips.length === 5 && snips.every((s) => /src="https:\/\/frostbyrne\.github\.io\/predict-explainer\/[a-z.]*#embed"/.test(s)), tag + " snippets");
      const links = await p.$$eval("nav.top a", (a) => a.map((x) => x.getAttribute("href")).join(" "));
      assert(links === "./index.html ./lab.html ./arith.html ./guess.html ./lessons.html", tag + " nav links");
      await p.uncheck("#showkeys").catch(() => {}); await p.check("#showkeys");
    } else {
      assert(!(await p.isVisible("nav.top")) && !(await p.isVisible("#l1")), tag + " prose hidden");
      assert(await p.isVisible("#calc") && await p.isVisible(".embedfoot"), tag + " widget + credit shown");
    }
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert(!overflow, tag + " horizontal overflow");
    const wide = await p.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && e.offsetParent).map((e) => e.tagName + "." + e.className).slice(0, 5));
    assert(!wide.length, tag + " elements past right edge: " + wide);
    await p.screenshot({ path: `${__dirname}/.cache/lessons-${tag}.png`, fullPage: !hash && w === 400 ? false : !hash });
    if (!hash && w === 400) { await p.evaluate(() => document.getElementById("l2").scrollIntoView()); await p.screenshot({ path: `${__dirname}/.cache/lessons-${tag}-l2.png` });
      await p.evaluate(() => document.getElementById("embeds").scrollIntoView()); await p.screenshot({ path: `${__dirname}/.cache/lessons-${tag}-emb.png` }); }
    assert(!errs.length, tag + " errors: " + errs.join(" | "));
    assert(!net.length, tag + " unexpected network requests: " + net.join(" "));
    console.log(tag, "ok so far; overflow:", overflow, "errors:", errs.length);
    await ctx.close();
  }
  // print preview
  const ctx = await b.newContext({ viewport: { width: 1000, height: 1200 }, colorScheme: "dark" });
  const p = await ctx.newPage(); await p.goto(url); await p.emulateMedia({ media: "print" });
  await p.pdf({ path: `${__dirname}/.cache/lessons-print.pdf`, format: "A4" });
  await p.screenshot({ path: `${__dirname}/.cache/lessons-print.png` });
  await b.close();
  console.log(process.exitCode ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED");
})();
