import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Exercise the actual wrapper rather than a duplicate of its diagnostic parser.
for (const [name, output, status, expected] of [
 ['launcher failure', 'compiler failed to start', 1, 1],
 ['compiler crash', 'fatal: compiler crashed', 137, 1],
 ['mobile diagnostic', 'src/a.ts(1,1): error TS2322: incompatible types', 2, 1],
 ['known submodule diagnostic', 'web/src/a.ts(1,1): error TS2322: incompatible types', 2, 0],
 ['success', '', 0, 0],
]) {
 test(name, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'strafe-typecheck-'));
  try {
   const bin = path.join(dir, 'npx');
   writeFileSync(bin, `#!/bin/sh\nprintf '%s\\n' '${output}'\nexit ${status}\n`);
   chmodSync(bin, 0o755);
   const result = spawnSync(process.execPath, [fileURLToPath(new URL('./typecheck.mjs', import.meta.url))], {
    env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH }, encoding: 'utf8',
   });
   assert.equal(result.status, expected, result.stdout + result.stderr);
   if (expected) assert.doesNotMatch(result.stdout, /typecheck ok/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
 });
}
