// Inline cm.js into page.html -> dist/artifact.html (fragment) and docs/index.html (full page for GitHub Pages)
const fs = require("fs");
const page = fs.readFileSync("page.html", "utf8").replace("/*CM_JS*/", () => fs.readFileSync("cm.js", "utf8") + "\n" + fs.readFileSync("lz.js", "utf8"));
fs.mkdirSync("dist", { recursive: true }); fs.mkdirSync("docs", { recursive: true });
fs.writeFileSync("dist/artifact.html", page);
fs.writeFileSync("docs/index.html", `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>\n</head>\n<body>\n${page}\n</body>\n</html>\n`);
console.log("built", page.length, "bytes");
