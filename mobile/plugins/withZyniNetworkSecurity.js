/**
 * ZyniVerse config plugin — TLS enforcement.
 *
 * The native app only talks to https://zyverse.in. TLS is terminated at
 * Cloudflare (the site is served through a Cloudflare Tunnel), so pinning old
 * Let's Encrypt/ISRG certificates makes every API call fail on devices with
 * `Network request failed`. We keep cleartext disabled and rely on the OS trust
 * store instead; Cloudflare's edge certificate rotates independently of us.
 *
 * The generated android/ folder is gitignored, so this plugin is the durable
 * source of truth: `expo prebuild` / `eas build` re-applies both the manifest
 * attributes and the res/xml config on every build.
 */
const fs = require('fs/promises');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
} = require('@expo/config-plugins');

const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="true">zyverse.in</domain>
  </domain-config>
</network-security-config>
`;

function withManifestAttributes(config) {
  return withAndroidManifest(config, (configProps) => {
    const manifestRoot = configProps.modResults.manifest || {};
    const application = Array.isArray(manifestRoot.application)
      ? manifestRoot.application[0]
      : null;
    if (!application) return configProps;
    application.$ = application.$ || {};
    application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    application.$['android:usesCleartextTraffic'] = 'false';
    return configProps;
  });
}

function withNetworkSecurityXml(config) {
  return withDangerousMod(config, [
    'android',
    async (configProps) => {
      const xmlDir = path.join(
        configProps.modRequest.projectRoot,
        'android',
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      await fs.mkdir(xmlDir, { recursive: true });
      await fs.writeFile(
        path.join(xmlDir, 'network_security_config.xml'),
        NETWORK_SECURITY_CONFIG,
        'utf8'
      );
      return configProps;
    },
  ]);
}

module.exports = function withZyniNetworkSecurity(config) {
  return withNetworkSecurityXml(withManifestAttributes(config));
};
