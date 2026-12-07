// Render docs/og.png (1200x630 social preview) from the live explainer
const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: "light" });
  await p.goto("file://" + process.cwd() + "/docs/index.html#embed");
  await p.waitForFunction(() => /verified/.test(document.getElementById("verify").textContent), null, { timeout: 30000 });
  await p.screenshot({ path: "docs/og.png" });
  await b.close();
})();
