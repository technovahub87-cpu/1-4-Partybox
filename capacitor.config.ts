import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.partybox.arcade',
  appName: 'Party Box 1-4',
  webDir: 'dist',
  backgroundColor: '#14072B',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#14072B',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    AdMob: {
      appId: 'ca-app-pub-3360182976868388~7864244112',
    },
    // Capacitor 8 injects real Android WindowInsets as CSS variables,
    // including on WebViews where env(safe-area-inset-*) reports zero.
    SystemBars: {
      insetsHandling: 'css',
    },
  },
};

export default config;
