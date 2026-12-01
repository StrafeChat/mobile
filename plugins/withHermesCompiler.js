/**
 * Expo config plugin: let the build use a Hermes compiler of its own, at build time, through
 * the environment:
 *
 *   STRAFE_HERMESC   path to a hermesc binary
 *
 * Without it the release build compiles the JavaScript bundle with the prebuilt hermesc that
 * the hermes-compiler package ships, as the generated project does. A build that may only use
 * software it built from source (F-Droid) builds hermesc from the Hermes source at the tag
 * React Native pins (node_modules/react-native/sdks/.hermesv1version) and points this at it.
 * See fdroid/README.md.
 *
 * Usage in app.json: "plugins": ["./plugins/withHermesCompiler"]
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// strafe: STRAFE_HERMESC';

function applyHermesCompiler(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  const out = gradle.replace(/^(\s*)hermesCommand = (.+)$/m, `$1hermesCommand = System.getenv('STRAFE_HERMESC') ?: ($2) ${MARKER}`);
  if (out === gradle) throw new Error('withHermesCompiler: could not find hermesCommand in app/build.gradle');
  return out;
}

module.exports = function withHermesCompiler(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') throw new Error('withHermesCompiler: expected a Groovy app/build.gradle');
    cfg.modResults.contents = applyHermesCompiler(cfg.modResults.contents);
    return cfg;
  });
};

module.exports.applyHermesCompiler = applyHermesCompiler;
