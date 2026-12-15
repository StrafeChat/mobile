import { readFileSync } from 'node:fs';
const base = new URL('../', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', base)));
const lock = JSON.parse(readFileSync(new URL('package-lock.json', base)));
const app = JSON.parse(readFileSync(new URL('app.json', base))).expo;
if (lock.version !== pkg.version || lock.packages[''].version !== pkg.version || app.version !== pkg.version.split('-')[0] || app.extra.releaseVersion !== pkg.version) {
 throw new Error('Mobile package, lock and native release identities disagree');
}
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== `v${pkg.version}`) throw new Error('Tag does not match package version');
if (!Number.isSafeInteger(app.android.versionCode) || app.android.versionCode < 1 || !/^\d+$/.test(app.ios.buildNumber) || Number(app.ios.buildNumber) < 1) throw new Error('Invalid native build number');
console.log(`Release identity: ${pkg.version}, native ${app.version}, Android ${app.android.versionCode}, iOS ${app.ios.buildNumber}`);
