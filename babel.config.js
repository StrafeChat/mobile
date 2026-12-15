const path = require('path');

const WEB = path.join(__dirname, 'web') + path.sep;

module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Patched URL parsing uses ES2024 /v literals; Hermes accepts their /u equivalent.
    plugins: ['@babel/plugin-transform-unicode-sets-regex'],
    overrides: [
      {
        // The shared web sources: Vite's import.meta.env has no meaning here.
        test: (filename) => typeof filename === 'string' && filename.startsWith(WEB),
        plugins: [require('./babel/import-meta-env')],
      },
    ],
  };
};
