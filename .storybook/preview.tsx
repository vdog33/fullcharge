import React from 'react';
import { View } from 'react-native';
import type { Preview } from '@storybook/react-native-web-vite';
import { C } from '../src/theme';

// Load the app's Archivo fonts (the device loads them with expo-font) so snapshots match the iPad/iPhone.
import a700 from '@expo-google-fonts/archivo/700Bold/Archivo_700Bold.ttf?url';
import a800 from '@expo-google-fonts/archivo/800ExtraBold/Archivo_800ExtraBold.ttf?url';
import a900 from '@expo-google-fonts/archivo/900Black/Archivo_900Black.ttf?url';
import n600 from '@expo-google-fonts/archivo-narrow/600SemiBold/ArchivoNarrow_600SemiBold.ttf?url';
import n700 from '@expo-google-fonts/archivo-narrow/700Bold/ArchivoNarrow_700Bold.ttf?url';
const FONTS: Record<string, string> = { Archivo_700Bold: a700, Archivo_800ExtraBold: a800, Archivo_900Black: a900, ArchivoNarrow_600SemiBold: n600, ArchivoNarrow_700Bold: n700 };
if (typeof document !== 'undefined' && !document.getElementById('fc-fonts')) {
  const el = document.createElement('style'); el.id = 'fc-fonts';
  el.textContent = Object.entries(FONTS).map(([fam, url]) => `@font-face{font-family:'${fam}';src:url('${url}') format('truetype');font-display:block;}`).join('\n');
  document.head.appendChild(el);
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
