const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  for (const [w, scheme] of [[1280, "light"], [400, "dark"]]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    await p.goto("file://" + process.cwd() + "/docs/index.html");
    await p.waitForFunction(() => /verified|failed/.test(document.getElementById("verify").textContent), null, { timeout: 30000 });
    const v = await p.textContent("#verify"); const stats = await p.textContent("#stats");
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    for (const id of ["ex2", "ex3"]) { await p.click("#" + id); await p.waitForTimeout(1500); console.log(id, await p.textContent("#stats"), (await p.textContent("#verify")).slice(0, 40)); }
    await p.click("#ex1"); await p.waitForTimeout(1500);
    await p.screenshot({ path: `/tmp/claude-1000/shot-${w}.png`, fullPage: false });
    console.log(w, scheme, "|", v.slice(0, 60), "|", stats, "| overflow:", overflow, "| errors:", errs);
  }
  await b.close();
})();
