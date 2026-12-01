import React from 'react';
import { View } from 'react-native';
import type { Preview } from '@storybook/react-native-web-vite';
import { C } from '../src/theme';

// Load the app's Archivo fonts (the device loads them with expo-font) so snapshots match the iPad/iPhone.
// Each .ttf file name is the font family the app asks for, e.g. Archivo_900Black.
const fonts = import.meta.glob('/node_modules/@expo-google-fonts/{archivo,archivo-narrow}/**/*.ttf', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
if (typeof document !== 'undefined' && !document.getElementById('fc-fonts')) {
  const css = Object.entries(fonts).map(([file, url]) => {
    const family = file.split('/').pop()!.replace(/\.ttf$/, '');
    return `@font-face{font-family:'${family}';src:url('${url}') format('truetype');font-display:block;}`;
  }).join('\n');
  const el = document.createElement('style'); el.id = 'fc-fonts'; el.textContent = css; document.head.appendChild(el);
}

const preview: Preview = {
  parameters: {
    backgrounds: { disable: true },
    layout: 'fullscreen',
    // Every story is snapshotted at iPhone and iPad (landscape) widths.
    chromatic: { viewports: [390, 1180], pauseAnimationAtEnd: true, delay: 300 },
  },
  decorators: [
    (Story) => (
      <View style={{ flex: 1, minHeight: '100%', backgroundColor: C.bg, padding: 20 }}>
        <Story />
      </View>
    ),
  ],
};
export default preview;
