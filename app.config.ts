import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'PrismTV',
  slug: 'prism-tv',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'prismtv',
  userInterfaceStyle: 'dark',
  icon: './assets/icon.png',
  splash: {
    image: './assets/icon.png',
    resizeMode: 'contain',
    backgroundColor: '#08090F',
  },
  ios: {
    bundleIdentifier: 'com.karab.prismtv',
    buildNumber: '1',
    supportsTablet: false,
    infoPlist: {
      NSAppTransportSecurity: {
        NSAllowsArbitraryLoads: true,
      },
      NSLocalNetworkUsageDescription:
        'PrismTV yerel ağdaki IPTV sunucularına ve medya akışlarına bağlanmak için yerel ağ izni kullanır.',
      NSFaceIDUsageDescription:
        'Gizli kategorilerin ve kilitli profillerin kilidini açmak için Face ID kullanılır.',
      UIBackgroundModes: ['audio'],
      CADisableMinimumFrameDurationOnPhone: true,
      UIFileSharingEnabled: true,
      LSSupportsOpeningDocumentsInPlace: true,
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: 'M3U Playlist',
          LSHandlerRank: 'Alternate',
          LSItemContentTypes: ['public.m3u-playlist'],
        },
        {
          CFBundleTypeName: 'PrismTV Backup',
          LSHandlerRank: 'Owner',
          LSItemContentTypes: ['com.karab.prismtv.backup'],
        },
      ],
      UTExportedTypeDeclarations: [
        {
          UTTypeIdentifier: 'com.karab.prismtv.backup',
          UTTypeDescription: 'PrismTV Backup Archive',
          UTTypeConformsTo: ['public.json', 'public.data'],
          UTTypeTagSpecification: {
            'public.filename-extension': ['prismbackup'],
          },
        },
      ],
    },
  },
  android: {
    package: 'com.karab.prismtv',
    adaptiveIcon: {
      foregroundImage: './assets/icon.png',
      backgroundColor: '#08090F',
    },
    permissions: [
      'INTERNET',
      'ACCESS_NETWORK_STATE',
      'USE_BIOMETRIC',
      'USE_FINGERPRINT',
      'WAKE_LOCK',
    ],
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    'expo-local-authentication',
    'expo-screen-orientation',
    [
      'expo-video',
      {
        supportsBackgroundPlayback: true,
        supportsPictureInPicture: true,
      },
    ],
    [
      'expo-build-properties',
      {
        ios: {
          deploymentTarget: '16.0',
          useFrameworks: 'static',
        },
        android: {
          usesCleartextTraffic: true,
        },
      },
    ],
    './plugins/withUnsignedPodfile',
  ],
  experiments: {
    typedRoutes: true,
  },
});
