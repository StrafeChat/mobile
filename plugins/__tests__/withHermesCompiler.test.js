const { describe, expect, it } = require('@jest/globals');
const { applyHermesCompiler } = require('../withHermesCompiler');

// The react block `expo prebuild` generates (SDK 57).
const GENERATED = `
react {
    hermesCommand = new File(["node", "--print", "require.resolve('hermes-compiler/package.json')"].execute(null, rootDir).text.trim()).getParentFile().getAbsolutePath() + "/hermesc/%OS-BIN%/hermesc"
    // hermesCommand = "$rootDir/my-custom-hermesc/bin/hermesc"
}
`;

describe('withHermesCompiler', () => {
  it('prefers STRAFE_HERMESC and falls back to the generated command', () => {
    const out = applyHermesCompiler(GENERATED);
    expect(out).toContain("hermesCommand = System.getenv('STRAFE_HERMESC') ?: (new File([");
    expect(out).toContain('"/hermesc/%OS-BIN%/hermesc")');
    // The commented-out example is left alone.
    expect(out).toContain('    // hermesCommand = "$rootDir/my-custom-hermesc/bin/hermesc"');
  });

  it('is idempotent and fails loudly when the generated file changes shape', () => {
    const once = applyHermesCompiler(GENERATED);
    expect(applyHermesCompiler(once)).toBe(once);
    expect(() => applyHermesCompiler('react {}\n')).toThrow(/hermesCommand/);
  });
});
