const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Injects unsigned code-signing flags into ios/Podfile post_install so GitHub Actions
 * can compile a clean unsigned .ipa for Sideloadly without a paid Apple Developer certificate.
 */
module.exports = function withUnsignedPodfile(config) {
  return withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      const podfilePath = path.join(modConfig.modRequest.platformProjectRoot, 'Podfile');
      if (!fs.existsSync(podfilePath)) {
        return modConfig;
      }

      let contents = fs.readFileSync(podfilePath, 'utf8');
      const marker = '# [PrismTV] Unsigned Sideloadly Podfile Patch';

      if (!contents.includes(marker)) {
        const patch = `
    ${marker}
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |build_cfg|
        build_cfg.build_settings['CODE_SIGNING_ALLOWED'] = 'NO'
        build_cfg.build_settings['CODE_SIGNING_REQUIRED'] = 'NO'
        build_cfg.build_settings['EXPANDED_CODE_SIGN_IDENTITY'] = ''
        build_cfg.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
      end
    end
`;
        if (contents.includes('post_install do |installer|')) {
          contents = contents.replace(
            /post_install do \|installer\|/,
            `post_install do |installer|${patch}`
          );
        } else {
          contents += `\npost_install do |installer|${patch}end\n`;
        }
        fs.writeFileSync(podfilePath, contents, 'utf8');
      }

      return modConfig;
    },
  ]);
};
