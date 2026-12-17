import { readFileSync, writeFileSync } from 'node:fs';
const sprite = readFileSync(new URL('../web/src/icons/strafe-solid.svg', import.meta.url), 'utf8');
const icons = {};
for (const [, name, viewBox, body] of sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)">([\s\S]*?)<\/symbol>/g)) {
  icons[name] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="currentColor">${body}</svg>`;
}
const output = '// Generated from the pinned web Strafe Solid sprite by scripts/sync-icons.mjs.\n// Phosphor MIT and Font Awesome CC BY 4.0; see web/CREDITS.md and web/public/licenses/.\nexport const NATIVE_ICONS: Readonly<Record<string, string>> = ' + JSON.stringify(icons, null, 2) + ';\n';
const target = new URL('../src/ui/nativeIcons.ts', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== output) throw Error('Native icons differ from the pinned web pack; run node scripts/sync-icons.mjs');
} else writeFileSync(target, output);
console.log(`Native Strafe Solid: ${Object.keys(icons).length} glyphs`);
