import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alshahd.hr',
  appName: 'GMC-HR',
  webDir: 'dist',
  server: {
    url: 'https://hr.shyawfactroy.com',
    cleartext: true,
    androidScheme: 'https',
    allowNavigation: ['hr.shyawfactroy.com', '*.shyawfactroy.com']
  }
};

export default config;