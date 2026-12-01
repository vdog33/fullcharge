// Storybook renders FULLCHARGE's React Native components in a browser (react-native-web) so Chromatic can
// snapshot them at phone and iPad sizes and flag any pixel change for review. See CLAUDE.md → Testing.
import path from 'node:path';
import type { StorybookConfig } from '@storybook/react-native-web-vite';

const mock = (f: string) => path.resolve(__dirname, 'mocks', f);

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  framework: { name: '@storybook/react-native-web-vite', options: {} },
  staticDirs: [{ from: '../assets', to: '/assets' }],
  async viteFinal(cfg) {
    cfg.resolve = cfg.resolve ?? {};
    cfg.resolve.alias = {
      ...(cfg.resolve.alias as Record<string, string> | undefined),
      // Native-only modules → small stand-ins, so components render the same as on the device.
      'expo-router': mock('expo-router.tsx'),
      'expo-constants': mock('expo-constants.ts'),
    };
    cfg.define = { ...cfg.define, 'process.env': {} };
    return cfg;
  },
};
export default config;
