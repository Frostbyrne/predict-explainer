// Headless test for guess.html: plays sentences at 1280 light, 400 dark and #embed; checks errors, overflow, bounds math.
const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  let fail = 0;
  for (const [w, scheme, hash] of [[1280, "light", ""], [400, "dark", ""], [900, "light", "#embed"]]) {
    const p = await b.newPage({ viewport: { width: w, height: 1000 }, colorScheme: scheme });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    await p.goto("file://" + process.cwd() + "/docs/guess.html" + hash);
    await p.waitForFunction(() => window.__guess && window.__guess.state.g);
    const math = await p.evaluate(() => { const B = window.__guess.bounds, u = [0, ...Array(27).fill(5)], one = [0, 10, ...Array(26).fill(0)];
      return { uni: B(u), one: B(one), sentOk: window.__guess.SENTENCES.every((s) => /^[A-Z ]+$/.test(s.text)) }; });
    const okMath = Math.abs(math.uni.upper - Math.log2(27)) < 1e-9 && Math.abs(math.uni.lower - Math.log2(27)) < 1e-9 && math.one.upper === 0 && math.one.lower === 0 && math.sentOk;
    // play: first 12 chars with one wrong guess each where possible, via physical keyboard
    const text = await p.evaluate(() => window.__guess.state.g.s.text);
    for (let i = 0; i < 12; i++) {
      const c = text[i], wrong = c === "E" ? "T" : "E";
      if (i % 2 === 0) await p.keyboard.press(wrong === " " ? "Space" : wrong);
      await p.keyboard.press(c === " " ? "Space" : c);
    }
    await p.keyboard.press("Shift+Slash");                       // "?" reveal
    await p.click('#keys button[data-k="Q"]'); await p.click('#keys button[data-k="Z"]');  // on-screen wrong guesses
    if (w === 400) await p.screenshot({ path: `.cache/guess-${w}-midgame.png`, fullPage: false });
    const triesTxt = (await p.textContent("#tries")).trim();
    await p.click('.cell.done[data-i="3"]'); await p.click("#mCold");
    const insp = (await p.textContent("#insp")).replace(/\s+/g, " ").slice(0, 120);
    const st1 = await p.evaluate(() => { const s = window.__guess.state; return { pos: s.pos, g: s.g.guesses.slice(0, 13) }; });
    await p.click("#mWarm");
    // finish this sentence by typing the rest
    for (let i = st1.pos; i < text.length; i++) await p.keyboard.press(text[i] === " " ? "Space" : text[i]);
    const msg = (await p.textContent("#msg")).replace(/\s+/g, " ");
    const stats = (await p.textContent("#stats")).replace(/\s+/g, " ");
    await p.screenshot({ path: `.cache/guess-${w}-${scheme}${hash ? "-embed" : ""}.png`, fullPage: true });
    await p.click("#next"); await p.click("#revealAll");
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const nGames = await p.evaluate(() => window.__guess.state.games.length);
    const pass = okMath && !overflow && errs.length === 0 && /Done!/.test(msg) && st1.g[12] === null && st1.g[0] >= 1 && nGames === 2 && /Q.*Z/.test(triesTxt);
    if (!pass) fail++;
    console.log(pass ? "PASS" : "FAIL", w, scheme, hash, "| math", okMath, "| tries:", triesTxt, "| guesses:", JSON.stringify(st1.g), "| insp:", insp, "| stats:", stats, "| msg:", msg.slice(0, 160), "| overflow:", overflow, "| errors:", errs);
  }
  await b.close(); process.exit(fail ? 1 : 0);
})();
