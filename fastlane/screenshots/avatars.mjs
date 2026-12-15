import { chromium } from "playwright-core";
const OUT = process.argv[2];
const av = { alex: ["#fed7aa", "#fb923c", "🦊"], maya: ["#bbf7d0", "#34d399", "🐼"], leo: ["#ddd6fe", "#8b5cf6", "🐙"],
  priya: ["#fbcfe8", "#ec4899", "🦄"], sam: ["#fef08a", "#f59e0b", "🐻"], jordan: ["#bfdbfe", "#3b82f6", "🦉"], noor: ["#fecdd3", "#fb7185", "🐰"] };
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
for (const [n, [a, c, e]] of Object.entries(av)) {
  await p.setContent(`<body style="margin:0;width:512px;height:512px;display:grid;place-items:center;background:radial-gradient(circle at 30% 25%,${a},${c});font:290px 'Noto Color Emoji';line-height:1"><span style="transform:translateY(12px)">${e}</span></body>`);
  await p.screenshot({ path: `${OUT}/avatar-${n}.png` });
}
await b.close();
