import { chromium } from "playwright-core";
import fs from "node:fs";
const [, , RAW, OUT, ITEMS, ICON, FONTDIR] = process.argv;
const f = (w) => "data:font/woff2;base64," + fs.readFileSync(`${FONTDIR}/outfit-latin-${w}-normal.woff2`).toString("base64");
const fonts = [500, 700, 800].map((w) => `@font-face{font-family:O;src:url(${f(w)}) format("woff2");font-weight:${w}}`).join("");
const icon = "data:image/png;base64," + fs.readFileSync(ICON).toString("base64");
const shot = (file) => "data:image/png;base64," + fs.readFileSync(`${RAW}/${file}`).toString("base64");
const items = JSON.parse(fs.readFileSync(ITEMS, "utf8"));
const bg = (W) => `background:
  radial-gradient(120% 60% at 50% 0%, rgba(80,155,107,.28), transparent 60%),
  repeating-linear-gradient(115deg, #15302a 0 ${Math.round(W * 0.16)}px, #112822 ${Math.round(W * 0.16)}px ${Math.round(W * 0.32)}px);`;
const page = (it, W, H) => {
  const phoneW = Math.round(W * 0.74), pad = Math.round(W * 0.075), head = Math.round(W * 0.092);
  return `<!doctype html><html><head><style>${fonts}
  *{margin:0;box-sizing:border-box} body{width:${W}px;height:${H}px;overflow:hidden;font-family:O,sans-serif;color:#fff;${bg(W)}}
  .top{padding:${pad * 1.2}px ${pad}px 0}
  .chip{display:inline-flex;align-items:center;gap:${W * 0.012}px;font-size:${W * 0.03}px;font-weight:700;color:#8fdcab;background:rgba(80,155,107,.16);border:2px solid rgba(143,220,171,.35);padding:${W * 0.01}px ${W * 0.026}px;border-radius:999px;margin-bottom:${W * 0.03}px}
  .chip svg{width:${W * 0.03}px;height:${W * 0.03}px}
  h1{font-size:${head}px;line-height:1.05;font-weight:800;letter-spacing:-.02em;max-width:94%;text-wrap:balance}
  p{margin-top:${W * 0.028}px;font-size:${W * 0.042}px;line-height:1.32;color:rgba(226,240,232,.78);font-weight:500;max-width:94%;text-wrap:pretty}
  .phone{position:absolute;left:50%;transform:translateX(-50%);top:${H * 0.335}px;width:${phoneW}px;padding:${phoneW * 0.024}px;background:#07090a;border-radius:${phoneW * 0.12}px;
    box-shadow:0 0 0 2px rgba(255,255,255,.13),0 ${W * 0.04}px ${W * 0.11}px rgba(0,0,0,.5)}
  .phone img{display:block;width:100%;border-radius:${phoneW * 0.098}px}
  </style></head><body><div class="top">
  ${it.chip ? `<div class="chip">${it.chip.includes("encrypted") ? `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z"/></svg>` : ""}${it.chip}</div>` : ""}
  <h1>${it.headline}</h1><p>${it.sub}</p></div>
  <div class="phone"><img src="${shot(it.file)}"></div></body></html>`;
};
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const W = 1080, H = 1920;
fs.mkdirSync(`${OUT}/phone`, { recursive: true });
const pg = await b.newPage({ viewport: { width: W, height: H } });
for (const [i, it] of items.entries()) {
  await pg.setContent(page(it, W, H), { waitUntil: "load" });
  await pg.evaluate(() => document.fonts.ready);
  await pg.screenshot({ path: `${OUT}/phone/${i + 1}.png` });
}
// Feature graphic 1024x500
const fg = await b.newPage({ viewport: { width: 1024, height: 500 } });
await fg.setContent(`<!doctype html><html><head><style>${fonts}
  *{margin:0;box-sizing:border-box} body{width:1024px;height:500px;overflow:hidden;font-family:O;color:#fff;${bg(940)}}
  .l{position:absolute;left:60px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;width:520px}
  .brand{display:flex;align-items:center;gap:14px;font-size:34px;font-weight:800;margin-bottom:24px;letter-spacing:-.01em}
  .brand img{width:60px;height:60px;border-radius:16px;box-shadow:0 0 0 2px rgba(255,255,255,.12)}
  h1{font-size:50px;line-height:1.04;font-weight:800;letter-spacing:-.02em}
  p{margin-top:16px;font-size:21px;color:rgba(226,240,232,.78);font-weight:500}
  .ph{position:absolute;width:236px;padding:6px;background:#07090a;border-radius:32px;box-shadow:0 0 0 2px rgba(255,255,255,.13),0 20px 50px rgba(0,0,0,.55)}
  .ph img{display:block;width:100%;border-radius:26px}
  </style></head><body>
  <div class="l"><div class="brand"><img src="${icon}">Strafe</div><h1>Chat that's actually yours.</h1><p>Encrypted, open source, and free to self-host.</p></div>
  <div class="ph" style="right:36px;top:64px;transform:rotate(6deg)"><img src="${shot("pm.png")}"></div>
  <div class="ph" style="right:240px;top:34px;transform:rotate(-4deg)"><img src="${shot("chat.png")}"></div>
  </body></html>`, { waitUntil: "load" });
await fg.evaluate(() => document.fonts.ready);
await fg.screenshot({ path: `${OUT}/featureGraphic.png` });
await b.close();
