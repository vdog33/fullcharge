import React from 'react';
import { View } from 'react-native';
import type { Preview } from '@storybook/react-native-web-vite';
import { C } from '../src/theme';

const preview: Preview = {
  parameters: {
    backgrounds: { disable: true },
    layout: 'fullscreen',
    // Every story is snapshotted at iPhone and iPad (landscape) widths.
    chromatic: { viewports: [390, 1180], pauseAnimationAtEnd: true },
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
