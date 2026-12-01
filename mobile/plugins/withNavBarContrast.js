// Turns off Android's automatic contrast scrim behind 3-button navigation, so the app's own
// cobalt navigation bar shows through the (transparent, edge-to-edge) system navigation bar.
const { withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

module.exports = function withNavBarContrast(config) {
  return withAndroidStyles(config, (cfg) => {
    cfg.modResults = AndroidConfig.Styles.assignStylesValue(cfg.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:enforceNavigationBarContrast',
      value: 'false',
      targetApi: '29',
    });
    return cfg;
  });
};
