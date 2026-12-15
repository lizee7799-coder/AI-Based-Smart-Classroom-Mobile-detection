const { withAppBuildGradle } = require('expo/config-plugins');

// CMake 3.22's ninja 1.10 fails on Windows paths over 260 chars; 4.1.2 ships ninja 1.12, which supports them.
const BLOCK = `android {
    externalNativeBuild { cmake { version "4.1.2" } }`;

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(BLOCK)) {
      const next = c.modResults.contents.replace(/^android \{/m, BLOCK);
      if (next === c.modResults.contents) throw new Error('with-cmake-version: android block not found');
      c.modResults.contents = next;
    }
    return c;
  });
