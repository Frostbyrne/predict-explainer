// Build every page fragment: inline /*CM_JS*/ (cm.js + lz.js), wrap in a full HTML skeleton for GitHub Pages.
// page.html -> docs/index.html (and dist/artifact.html); other fragments -> docs/<name>.html
const fs = require("fs");
const lib = () => fs.readFileSync("cm.js", "utf8") + "\n" + fs.readFileSync("lz.js", "utf8");
const wrap = (page) => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>\n</head>\n<body>\n${page}\n</body>\n</html>\n`;
fs.mkdirSync("dist", { recursive: true }); fs.mkdirSync("docs", { recursive: true });
const pages = { "page.html": "index.html", "lab.html": "lab.html", "arith.html": "arith.html", "guess.html": "guess.html", "lessons.html": "lessons.html" };
for (const [src, out] of Object.entries(pages)) {
  if (!fs.existsSync(src)) continue;
  const page = fs.readFileSync(src, "utf8").replace("/*CM_JS*/", lib);
  fs.writeFileSync("docs/" + out, wrap(page));
  if (src === "page.html") fs.writeFileSync("dist/artifact.html", page);
  console.log("built", out, page.length, "bytes");
}
