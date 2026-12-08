// The preplan's info, in the cut sheet's place: Contacts (one-tap call) · Shut-offs & spots · Notes.
// Used on the preplan page and on the right side of command view. Text is the chief's own words, shown as written.
import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Btn, Muted, Notice, Pill, TabBar, st } from './ui';
import { kindLabel, Preplan, sortSpots, spotKind, telHref } from '../lib/preplans-core';
import { C, F, S } from '../theme';

type Tab = 'contacts' | 'spots' | 'notes';

export function PreplanPanel({ p, onSpot }: { p: Preplan; onSpot?: (lat: number, lng: number) => void }) {
  const [tab, setTab] = useState<Tab>(p.contacts.length ? 'contacts' : 'spots');
  const spots = sortSpots(p.spots);
  return (
    <View style={{ gap: S.block }}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Pill label={kindLabel(p.kind)} icon="doc" />
          {p.status === 'approved' ? <Pill tone="ok" label="Chief approved" icon="check" /> : <Pill tone="recall" label="Draft — not shown on scene" icon="warn" />}
        </View>
        <Text style={{ color: C.text, fontFamily: F.display, fontSize: 24 }}>{p.name}</Text>
        {!!p.address && <Muted>{p.address}</Muted>}
      </View>

      <TabBar label="Preplan" value={tab} onChange={setTab} tabs={[
        { key: 'contacts', label: `Contacts${p.contacts.length ? ` ${p.contacts.length}` : ''}`, icon: 'phone' },
        { key: 'spots', label: `Shut-offs ${spots.length}`, icon: 'power' },
        { key: 'notes', label: 'Notes', icon: 'doc' },
      ]} />

      {tab === 'contacts' && (p.contacts.length ? p.contacts.map((c, i) => {
        const tel = telHref(c.phone);
        return <Btn key={i} tone="hazmat" icon="phone" label={c.label} sub={c.phone} disabled={!tel} reason="Phone number isn't valid — tell your chief."
          onPress={() => tel && Linking.openURL(tel).catch(() => {})} />;
      }) : <Muted>No contacts in this preplan yet.</Muted>)}

      {tab === 'spots' && (spots.length ? spots.map((s) => {
        const k = spotKind(s.kind);
        return (
          <View key={s.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 2, borderColor: C.line, borderRadius: 10, padding: 10 }}>
            <View style={{ minWidth: 76, alignItems: 'center', paddingVertical: 4, borderRadius: 6, borderWidth: 2, borderColor: k.color, backgroundColor: '#000' }}>
              <Text style={{ color: k.color, fontFamily: F.narrowBold, fontSize: 15 }}>{k.short}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[st.body, { fontWeight: '700' }]}>{s.label}</Text>
              <Muted>{k.label}{s.note ? ` · ${s.note}` : ''}</Muted>
            </View>
            {onSpot && <Btn size="sm" tone="outline" icon="target" label="Map" onPress={() => onSpot(s.lat, s.lng)} />}
          </View>
        );
      }) : <Muted>No spots marked yet.</Muted>)}

      {tab === 'notes' && (p.notes.trim()
        ? <Text style={[st.body, { lineHeight: 26 }]}>{p.notes}</Text>
        : <Muted>No notes in this preplan.</Muted>)}

      <Notice tone="warn">Department preplan — verify on scene. Updated {new Date(p.updated_at).toLocaleDateString()}.</Notice>
    </View>
  );
}
