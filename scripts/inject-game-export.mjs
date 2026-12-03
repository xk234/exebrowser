import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(process.cwd(), "public");
let changed = 0, scanned = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name), rel = relative(root, path).replace(/\\/g, "/");
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!name.endsWith(".html")) continue;
    if (!(/(^|\/)run\//.test(rel) || rel === "dos-emulator/index.html")) continue;
    let html = readFileSync(path, "utf8"); scanned++;
    html = html.replaceAll("/dos-embed.js?v=38", "/dos-embed.js?v=39");
    if (!/id=["'](?:dos-embed|exe-embed)["']|class=["'][^"']*iframe-embed-wrap/.test(html)) continue;
    if (html.includes("/game-export.js?v=1")) continue;
    const tag = '\n<script src="/game-export.js?v=1"></script>\n';
    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, tag + "</body>");
    else html += tag;
    writeFileSync(path, html, "utf8"); changed++;
  }
}
walk(root);
console.log("Game export injection: " + changed + " runner pages updated (" + scanned + " HTML files checked).");
