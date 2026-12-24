// Draws the extension's icons. node tools/icons.js
const { chromium } = require("playwright"), path = require("path");
// The store wants a 96 pixel picture with 16 empty pixels around it in the 128 one.
// Lines of text, one of them lit, with the timer tag at its side. Small sizes keep only the lit line and one above and below.
const big = `<rect width="128" height="128" rx="28" fill="#0b6b60"/><g fill="#5fa79d"><rect x="28" y="27" width="72" height="10" rx="5"/><rect x="28" y="91" width="50" height="10" rx="5"/></g><rect x="18" y="49" width="92" height="30" rx="9" fill="#ffd84d"/><rect x="30" y="59" width="68" height="10" rx="5" fill="#0b3f39"/>`;
const small = `<rect width="128" height="128" rx="28" fill="#0b6b60"/><g fill="#9fd0c8"><rect x="24" y="18" width="80" height="16" rx="6"/><rect x="24" y="94" width="56" height="16" rx="6"/></g><rect x="14" y="46" width="100" height="36" rx="10" fill="#ffd84d"/>`;
(async () => {
  const b = await chromium.launch();
  for (const n of [16, 32, 48, 128]) {
    const p = await b.newPage({ viewport: { width: n, height: n } });
    await p.setContent(`<body style="margin:0;background:none"><svg style="display:block" width="${n}" height="${n}" viewBox="${n === 128 ? "-16 -16 160 160" : "0 0 128 128"}">${n > 40 ? big : small}</svg>`);
    await p.screenshot({ path: path.join(__dirname, `../extension/icon${n}.png`), omitBackground: true });
  }
  await b.close();
})();
