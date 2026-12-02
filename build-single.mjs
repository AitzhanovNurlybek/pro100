// Собирает всё приложение в один файл dist/prised100.html: стили, скрипты и иконка внутри.
// Открывается без сервера (двойным кликом или с телефона). Облака в нём нет — записи на устройстве.
//   node build-single.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const strip = (src) => src
  .replace(/^import[\s\S]*?from\s+"[^"]+";\s*$/gm, "")
  .replace(/^export\s+(?=(async\s+)?(function|const|let))/gm, "");

const program = strip(read("js/program.js"));
const game = strip(read("js/game.js"));
const storeSrc = strip(read("js/store.js"));
const app = strip(read("js/app.js"));
const storeNames = ["defaults", "normalize", "loadLocal", "saveLocal", "hasRecords", "cloud", "checkCloud", "authenticate", "logout", "pull", "push"];

const js = `(function(){"use strict";
${program}
${game}
const store = (function(){
${storeSrc}
return { ${storeNames.join(", ")} };
})();
${app}
})();`;

const svg = read("icons/icon.svg");
const svgUri = "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
const png = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "icons/apple-touch-icon.png")).toString("base64");

let html = read("index.html")
  .replace(/<link rel="manifest"[^>]*>\n?/, "")
  .replace(/<meta property="og:image"[^>]*>\n?/, "")
  .replace(/href="\/icons\/icon\.svg"/, `href="${svgUri}"`)
  .replace(/href="\/icons\/apple-touch-icon\.png"/, `href="${png}"`)
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>\n${read("css/app.css")}\n</style>`)
  .replace(/<script type="module"[^>]*><\/script>/, () => `<script>\n${js}\n</script>`);

fs.mkdirSync(path.join(ROOT, "dist"), { recursive: true });
const out = path.join(ROOT, "dist", "prised100.html");
fs.writeFileSync(out, html);
console.log(out, Math.round(html.length / 1024) + " КБ");
