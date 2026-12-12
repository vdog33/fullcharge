// Day / Night slider that sits beside Move fire on the zone maps.
import React from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { DayNightSwitch } from './DayNightSwitch';

const meta: Meta = { title: 'Zones / Day-Night slider' };
export default meta;
type S = StoryObj;

const Frame = ({ children }: { children: React.ReactNode }) => <View style={{ padding: 16, backgroundColor: '#3B4A3A', alignItems: 'flex-start' }}>{children}</View>;

export const DayAuto: S = { name: 'Day — auto', render: () => <Frame><DayNightSwitch night={false} auto onFlip={() => {}} /></Frame> };
export const NightAuto: S = { name: 'Night — auto', render: () => <Frame><DayNightSwitch night auto onFlip={() => {}} /></Frame> };
export const NightByHand: S = { name: 'Night — set by hand', render: () => <Frame><DayNightSwitch night auto={false} onFlip={() => {}} /></Frame> };
