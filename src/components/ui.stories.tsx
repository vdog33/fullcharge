// Design-system stories: Chromatic snapshots these at phone and iPad widths on every PR.
// The "Button hierarchy" story is the living version of CLAUDE.md → Design Guidelines.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { BigNav, Btn, Card, Chips, Empty, Field, Notice, Pill, TabBar } from './ui';
import { C } from '../theme';

const meta: Meta = { title: 'Design system' };
export default meta;
type S = StoryObj;

const Lbl = ({ children }: { children: string }) => <Text style={{ color: C.muted, fontSize: 15, fontWeight: '700', letterSpacing: 1, marginTop: 18, marginBottom: 6 }}>{children}</Text>;

export const ButtonHierarchy: S = {
  name: 'Button hierarchy',
  render: () => (
    <View style={{ gap: 10, maxWidth: 560 }}>
      <Lbl>1 · PRIMARY — red, one per screen</Lbl>
      <Btn big tone="red" icon="cam" label="Take photo" />
      <Lbl>2 · SECONDARY — yellow</Lbl>
      <Btn tone="hazmat" icon="share" label="Share to zone" />
      <Lbl>2a · SECONDARY ALTERNATIVE — black, red / yellow icon</Lbl>
      <Btn tone="neutral" accent="red" icon="pin" label="Isolation zones + map" />
      <Btn tone="neutral" accent="yellow" icon="book" label="ERG Guide 147" />
      <Lbl>3 · TERTIARY — black or white outline</Lbl>
      <Btn tone="neutral" label="Quick sheet — offline" />
      <Btn tone="outline" size="sm" label="Original PDF (needs signal)" />
      <Lbl>DESTRUCTIVE — tertiary, red text, always confirms</Lbl>
      <Btn tone="danger" icon="x" label="End incident" />
      <Lbl>DISABLED — keeps its place, says why</Lbl>
      <Btn tone="red" label="I agree" disabled reason="Tick the box above." />
    </View>
  ),
};

export const BigNavs: S = {
  name: 'Big navigation buttons',
  render: () => (
    <View style={{ gap: 14, maxWidth: 560 }}>
      <BigNav tone="red" icon="plus" title="START NEW" sub="Identify the vehicle" onPress={() => {}} />
      <BigNav icon="fire" title="ACTIVE" sub="2 live in your zone" onPress={() => {}} />
      <BigNav icon="clock" title="PAST" onPress={() => {}} />
    </View>
  ),
};

export const Notices: S = {
  render: () => (
    <View style={{ gap: 12, maxWidth: 640 }}>
      <Notice tone="warn" title="Verify on scene">Peel-and-peek, badges and labels before you cut.</Notice>
      <Notice tone="danger" title="Recall">This model has an open battery recall.</Notice>
      <Notice tone="ok" title="Works offline">Cut sheets, VIN decoder and maps are on this device.</Notice>
      <Notice tone="info" title="No signal">Photo ID needs signal — use VIN, voice or manual.</Notice>
    </View>
  ),
};

export const PillsAndFields: S = {
  name: 'Pills and fields',
  render: () => (
    <View style={{ gap: 12, maxWidth: 640 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Pill label="Offline" tone="ok" icon="check" /><Pill label="Recall" tone="recall" /><Pill label="Needs signal" tone="sig" /><Pill label="ERG 147" />
      </View>
      <Card><Field label="Battery" value="Lithium-ion · 400 V" /><Field label="ERG guide" value="147" /></Card>
    </View>
  ),
};

function TabsDemo() {
  const [t, setT] = useState<'disable' | 'cut' | 'fire'>('cut');
  return <TabBar tabs={[{ key: 'disable', label: 'Disable', icon: 'power' }, { key: 'cut', label: 'Cut', icon: 'cut' }, { key: 'fire', label: 'Fire', icon: 'fire' }] as const} value={t} onChange={setT} />;
}
export const Tabs: S = { name: 'Vehicle tabs', render: () => <TabsDemo /> };

function ChipsDemo() {
  const [v, setV] = useState<string | undefined>('SUVs');
  return <Chips label="Body" options={['Cars', 'SUVs', 'Trucks', 'Vans', 'Heavy'].map((x) => ({ key: x, label: x }))} value={v} onChange={setV} />;
}
export const BodyChips: S = { name: 'Search chips', render: () => <ChipsDemo /> };

export const EmptyState: S = { name: 'Empty state', render: () => <Empty icon="search" title="No matches" body="Try the brand, a nickname or the VIN." /> };
