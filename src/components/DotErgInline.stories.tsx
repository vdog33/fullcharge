// Command view ERG pane: the DOT ERG guide shown in place. The PDF needs a device, so in Storybook these show the
// guide choice, the hydrogen / hybrid warnings, and the offline fallbacks.
import React from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { DotErgInline } from './DotErgInline';
import { ergFor } from '../lib/chem-guide';

const meta: Meta = { title: 'Command view / ERG pane' };
export default meta;
type S = StoryObj;

export const Lithium: S = { name: 'Lithium-ion — Guide 147', render: () => <View style={{ maxWidth: 560 }}><DotErgInline check={ergFor('BEV', 'lithium-ion')} height={420} /></View> };
export const Hydrogen: S = { name: 'Hydrogen — 115 + 147 switch', render: () => <View style={{ maxWidth: 560 }}><DotErgInline check={ergFor('FCEV')} height={420} /></View> };
export const Nimh: S = { name: 'NiMH hybrid — Guide 171', render: () => <View style={{ maxWidth: 560 }}><DotErgInline check={ergFor('HEV', 'nimh')} height={420} /></View> };
