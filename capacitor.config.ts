import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alshahd.hr',
  appName: 'GMC-HR',
  webDir: 'dist',
  server: {
    url: 'https://gmc-kalar.com',
    cleartext: true,
    androidScheme: 'https',
    allowNavigation: ['gmc-kalar.com', '*.gmc-kalar.com']
  },
  plugins: {
    CapacitorUpdater: {
      autoUpdate: true
    }
  }
};

export default config;