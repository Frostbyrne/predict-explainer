const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  for (const [w, scheme, hash] of [[1280, "light", ""], [400, "dark", ""], [900, "light", "#embed"]]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    await p.goto("file://" + process.cwd() + "/docs/index.html" + hash);
    await p.waitForFunction(() => /verified|failed/.test(document.getElementById("verify").textContent), null, { timeout: 30000 });
    await p.click("#ex2"); await p.waitForTimeout(800); await p.click("#vlz"); await p.waitForTimeout(300);
    await p.click('.heat span[data-i="120"]'); await p.keyboard.press("ArrowRight");
    const insp = (await p.textContent("#insp")).replace(/\s+/g, " ").slice(0, 140);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await p.screenshot({ path: `/tmp/claude-1000/v2-${w}.png` });
    console.log(w, scheme, hash, "| stats:", await p.textContent("#stats"), "| insp:", insp, "| overflow:", overflow, "| errors:", errs);
  }
  await b.close();
})();
