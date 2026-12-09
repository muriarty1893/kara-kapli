// Android Auto Backup rules that keep the SQLite ledger (and every other file) in Google's backup,
// but leave the SecureStore device token out: its Keystore key is not restored on a new phone, so
// a restored token would be undecryptable.
// expo-secure-store's own rules carry <include domain="sharedpref">, which restricts the backup to
// shared prefs only and silently drops the database; so it is configured with
// configureAndroidBackup:false and these rules (exclude only, no <include>) replace it.
// SecureStore keeps its prefs in shared_prefs/SecureStore.xml, and sharedpref paths are file names
// including the .xml extension.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const EXCLUDE = '<exclude domain="sharedpref" path="SecureStore.xml"/>';

const BACKUP_RULES = `<?xml version="1.0" encoding="utf-8"?>
<!-- Auto Backup for Android 11 and lower: everything except the SecureStore device token -->
<full-backup-content>
  ${EXCLUDE}
</full-backup-content>
`;

const EXTRACTION_RULES = `<?xml version="1.0" encoding="utf-8"?>
<!-- Auto Backup / device transfer for Android 12 and higher: everything except the SecureStore device token -->
<data-extraction-rules>
  <cloud-backup>
    ${EXCLUDE}
  </cloud-backup>
  <device-transfer>
    ${EXCLUDE}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = function withBackupRules(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:fullBackupContent'] = '@xml/kk_backup_rules';
    app.$['android:dataExtractionRules'] = '@xml/kk_data_extraction_rules';
    return cfg;
  });
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'kk_backup_rules.xml'), BACKUP_RULES);
      fs.writeFileSync(path.join(dir, 'kk_data_extraction_rules.xml'), EXTRACTION_RULES);
      return cfg;
    },
  ]);
};
