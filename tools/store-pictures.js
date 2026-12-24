// Takes the pictures for the Chrome Web Store from the demo page. node tools/store-pictures.js <folder>
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
const demo = path.join(__dirname, "../demo"), out = process.argv[2];
const server = http.createServer((req, res) => {
  const file = req.url === "/" ? "/index.html" : req.url;
  try {
    let body = fs.readFileSync(demo + file);
    // Without the demo's own bar and its "saved for this demo" note, which the extension does not have.
    if (file === "/index.html") body = body.toString().replace("</head>", "<style>.ctl{display:none!important}.blink{animation:none!important}</style></head>").replace(/^\s*c\.sample=.*$/m, "");
    res.setHeader("content-type", (file.endsWith("js") ? "text/javascript" : "text/html") + ";charset=utf-8");
    res.end(body);
  } catch { res.statusCode = 404; res.end(); }
}).listen(8177);

(async () => {
  const browser = await chromium.launch();
  const open = async (scheme, hebrew) => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: scheme });
    await p.goto("http://localhost:8177/");
    if (hebrew) await p.evaluate(() => document.getElementById("lang").click());
    return p;
  };
  const select = async (p, css, from, to, at = 0.5) => {
    await p.evaluate(([css, from, to, at]) => {
      const all = document.querySelectorAll(css), r = document.createRange();
      scrollBy(0, all[from].getBoundingClientRect().top - innerHeight * at);
      r.setStart(all[from], 0); r.setEnd(all[to], all[to].childNodes.length);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    }, [css, from, to, at]);
    await p.waitForTimeout(500);
  };
  const press = (p, name) => p.locator(`#text-focus-button [data-do=${name}]`).click();
  const shot = async (p, name) => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, name + ".png") }); };
  const read = async (p) => { for (let i = 0; i < 6; i++) { await p.keyboard.press("ArrowDown"); await p.waitForTimeout(1900); } };

  await Promise.all([
    (async () => { const p = await open("light"); await select(p, "article p", 0, 4, 0.3); await press(p, "focus"); await read(p); await shot(p, "1-focus"); })(),
    (async () => {
      const p = await open("light"); await select(p, ".tab tbody td", 0, 8, 0.35); await press(p, "table"); await p.waitForTimeout(400);
      await p.locator("#text-focus-panel th button", { hasText: "Rating" }).click(); await p.locator("#text-focus-panel th button", { hasText: "Rating" }).click();
      await shot(p, "2-table");
    })(),
    (async () => { const p = await open("light"); await select(p, ".know u", 2, 2, 0.35); await press(p, "ask"); await shot(p, "3-what-is-this"); })(),
    (async () => { const p = await open("light", true); await select(p, "article p", 0, 4, 0.3); await press(p, "focus"); await read(p); await shot(p, "4-hebrew"); })(),
    (async () => { const p = await open("dark"); await select(p, ".know u", 1, 1, 0.35); await press(p, "ask"); await shot(p, "5-dark"); })(),
    (async () => {
      const p = await browser.newPage({ viewport: { width: 440, height: 280 } });
      const line = (y, w, o) => `<rect x="70" y="${y}" width="${w}" height="16" rx="8" fill="#fff" opacity="${o}"/>`;
      await p.setContent(`<body style="margin:0"><svg width="440" height="280" style="display:block"><rect width="440" height="280" fill="#0b6b60"/>${line(28, 300, .13)}${line(62, 270, .2)}${line(96, 300, .3)}<rect x="92" y="122" width="292" height="40" rx="12" fill="#ffd84d"/><rect x="110" y="134" width="240" height="16" rx="8" fill="#0b3f39"/><path d="M26 124h40a8 8 0 0 1 8 8v3l9 7-9 7v3a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8v-20a8 8 0 0 1 8-8z" fill="#fff"/><text x="46" y="148" text-anchor="middle" font-family="system-ui" font-weight="700" font-size="17" fill="#1b1f24">0:12</text>${line(172, 300, .3)}${line(206, 220, .2)}${line(240, 290, .13)}</svg>`);
      await p.screenshot({ path: path.join(out, "small-promo.png") });
    })(),
  ]);
  await browser.close();
  server.close();
})();
