// ERG tab: the manufacturer's full guide shown right in the tab. Sample guides are made up. The PDF itself needs a
// device or signal, so these stories cover the states around it (year switch, no guide, not on device).
import React from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { ErgInline } from './ErgInline';
import type { Guide } from '../lib/match-core';

const meta: Meta = { title: 'Vehicle / ERG tab' };
export default meta;
type S = StoryObj;

const guide = (years: string, yearFrom: number): Guide => ({
  key: `demo-${yearFrom}`, make: 'Sample', model: 'Model E', years, yearFrom, powertrain: 'BEV',
  docType: 'erg', file: '', sourceUrl: '', bytes: 0, sha256: 'demo',
} as Guide);

export const TwoModelYears: S = { name: 'Two guides — year switch', render: () => <View style={{ maxWidth: 560 }}><ErgInline guides={[guide('2021–2023', 2021), guide('2024–present', 2024)]} height={420} /></View> };
export const NoGuide: S = { name: 'No full guide', render: () => <View style={{ maxWidth: 560 }}><ErgInline guides={[]} height={420} /></View> };
export const NoFile: S = { name: 'Guide listed, no file', render: () => <View style={{ maxWidth: 560 }}><ErgInline guides={[guide('2024–present', 2024)]} height={420} /></View> };
