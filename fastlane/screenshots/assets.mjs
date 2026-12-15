import { chromium } from "playwright-core";
const OUT = process.argv[2];
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
const icons = {
  "pixel-forge": ["#7c3aed", "#ec4899", "🕹️"],
  "synthwave": ["#1e3a8a", "#d946ef", "🎧"],
  "trail": ["#065f46", "#84cc16", "🏔️"],
  "books": ["#92400e", "#f59e0b", "📚"],
};
for (const [n, [a, c, e]] of Object.entries(icons)) {
  await p.setContent(`<body style="margin:0;width:512px;height:512px;display:grid;place-items:center;background:linear-gradient(135deg,${a},${c});font:300px 'Noto Color Emoji'">${e}</body>`);
  await p.screenshot({ path: `${OUT}/${n}.png` });
}
// A pixel-art game scene, posted in #showcase
await p.setViewportSize({ width: 1200, height: 675 });
await p.setContent(`<body style="margin:0"><canvas id=c width=240 height=135 style="width:1200px;height:675px;image-rendering:pixelated"></canvas><script>
const x=c.getContext('2d');
const g=x.createLinearGradient(0,0,0,135);g.addColorStop(0,'#1b1446');g.addColorStop(.55,'#c2417a');g.addColorStop(.8,'#f6a35b');x.fillStyle=g;x.fillRect(0,0,240,135);
x.fillStyle='#ffe29a';for(let r=22;r>0;r--){x.beginPath();x.arc(170,78,r,0,7);x.fill();}
x.fillStyle='#fff6';[[20,12],[60,20],[100,8],[140,18],[210,10],[35,30],[190,28]].forEach(([a,b])=>x.fillRect(a,b,1,1));
function hills(col,base,amp,f,ph){x.fillStyle=col;for(let i=0;i<240;i++){const h=base+Math.round(Math.sin(i*f+ph)*amp+Math.sin(i*f*2.7)*amp*.4);x.fillRect(i,h,1,135-h);}}
hills('#5a2a6e',80,10,.035,1);hills('#3a1d55',92,8,.05,3);hills('#24123d',104,6,.08,0);
x.fillStyle='#120a22';x.fillRect(0,118,240,17);
x.fillStyle='#120a22';[[30,96],[48,100],[200,94],[220,99]].forEach(([a,b])=>{x.fillRect(a,b,3,22);x.fillRect(a-4,b-6,11,8);x.fillRect(a-2,b-10,7,5);});
// hero
x.fillStyle='#ffd166';x.fillRect(110,106,6,7);x.fillStyle='#ef476f';x.fillRect(110,104,6,3);x.fillStyle='#06d6a0';x.fillRect(109,113,8,5);x.fillStyle='#1b1446';x.fillRect(114,108,1,1);
// water shimmer
x.fillStyle='#f6a35b55';for(let i=0;i<14;i++)x.fillRect(150+((i*13)%40),122+(i%3)*4,6,1);
</script></body>`);
await p.screenshot({ path: `${OUT}/showcase.png` });
await b.close();
