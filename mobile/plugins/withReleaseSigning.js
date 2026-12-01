// Signs release builds with the private key kept outside the repo at
// ~/.config/karakapli-signing/signing.properties (storeFile, storePassword, keyAlias, keyPassword).
// Every update must be signed with the same key, or Android refuses to install it over the old app.
// Without that file the build fails instead of silently signing with the public debug key.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// kara-kapli release signing';
const SIGNING = `
    ${MARK}
    def kkSigning = new File(System.getProperty('user.home'), '.config/karakapli-signing/signing.properties')
    def kkProps = new Properties()
    if (kkSigning.exists()) kkSigning.withInputStream { kkProps.load(it) }
    signingConfigs {
        release {
            if (kkSigning.exists()) {
                storeFile file(kkProps['storeFile'])
                storePassword kkProps['storePassword']
                keyAlias kkProps['keyAlias']
                keyPassword kkProps['keyPassword']
            }
        }
    }
    gradle.taskGraph.whenReady { graph ->
        if (graph.allTasks.any { it.name.contains('Release') } && !kkSigning.exists()) {
            throw new GradleException("Release signing key missing: " + kkSigning)
        }
    }
`;

function applySigning(g) {
  if (g.includes(MARK)) return g;
  g = g.replace(/(\n\s*buildTypes \{)/, `${SIGNING}$1`);
  // Only the release build type switches keys; debug builds keep the debug key.
  return g.replace(/(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = applySigning(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.applySigning = applySigning;
