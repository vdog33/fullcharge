// Preplan panel (the cut sheet's place in command view for a preplanned site). Sample data is made up — not a real facility.
import React from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { PreplanPanel } from './PreplanPanel';
import type { Preplan } from '../lib/preplans-core';

const meta: Meta = { title: 'Preplans / Panel' };
export default meta;
type S = StoryObj;

const sample: Preplan = {
  id: 'demo', group_id: 'zone', kind: 'charging', name: 'Sample charging lot', address: '100 Example St',
  lat: 33.2, lng: -117.24, status: 'approved', updated_at: '2026-12-08T12:00:00Z',
  notes: 'Sample notes. Enter from the north gate. Battery cabinet behind the chargers on the east side.',
  contacts: [{ label: 'Site operator 24/7', phone: '(555) 555-0100' }, { label: 'Property security', phone: '555-555-0199 x2' }],
  spots: [
    { id: '1', kind: 'charger_shutoff', label: 'EPO — chargers 1–8', lat: 33.2, lng: -117.24 },
    { id: '2', kind: 'battery', label: 'Battery cabinet', lat: 33.2, lng: -117.24, note: 'Key in Knox box' },
    { id: '3', kind: 'knox', label: 'Knox box — north gate', lat: 33.2, lng: -117.24 },
  ],
};

export const Approved: S = { render: () => <View style={{ maxWidth: 560 }}><PreplanPanel p={sample} /></View> };
export const Draft: S = { render: () => <View style={{ maxWidth: 560 }}><PreplanPanel p={{ ...sample, status: 'draft' }} /></View> };
export const Empty: S = { render: () => <View style={{ maxWidth: 560 }}><PreplanPanel p={{ ...sample, contacts: [], spots: [], notes: '' }} /></View> };

// Spot photo viewer, "no photo" state (the photo states need a device / storage).
import { SpotPhoto } from './SpotPhoto';
export const SpotPhotoNone: S = { name: 'Spot photo — no photo', render: () => <SpotPhoto spot={sample.spots[0]} onClose={() => {}} /> };

// Quick view + site liaison + NFPA site details (sample, made up).
export const WithSiteDetails: S = { name: 'Quick view, liaison, site details', render: () => <View style={{ maxWidth: 560 }}><PreplanPanel p={{ ...sample, kind: 'bess', approved_at: '2026-12-01T12:00:00Z',
  contacts: [{ label: 'Site operator 24/7', phone: '(555) 555-0100', role: 'liaison' }, ...sample.contacts],
  spots: [...sample.spots, { id: '4', kind: 'hydrant', label: 'Hydrant — Main St', lat: 33.2, lng: -117.24 }, { id: '5', kind: 'riser', label: 'Riser room', lat: 33.2, lng: -117.24 }],
  details: { construction: 'Type II', sprinklered: 'Yes', bess_chem: 'LFP', bess_kwh: '2,000', bess_shutdown: 'EPO at the north gate, then call the operator.' } }} /></View> };
