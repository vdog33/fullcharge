// The preplan's info, in the cut sheet's place: Contacts (one-tap call) · Shut-offs & spots · Notes.
// Used on the preplan page and on the right side of command view. Text is the chief's own words, shown as written.
import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Linking, Pressable, Text, View } from 'react-native';
import { Btn, Muted, Pill, TabBar, st } from './ui';
import { DETAIL_GROUPS, detailRows, kindLabel, ownerName, Preplan, quickGroups, sizeLabel, sortContacts, Spot, spotKind, telHref } from '../lib/preplans-core';
import { SpotPhoto } from './SpotPhoto';
import { Icon } from './Icon';
import { C, F, S } from '../theme';

type Tab = 'quick' | 'contacts' | 'details' | 'notes' | 'docs';

export function PreplanPanel({ p, onSpot }: { p: Preplan; onSpot?: (lat: number, lng: number, id: string) => void }) {
  const r = useRouter();
  const [tab, setTab] = useState<Tab>('quick'); // NFPA quick-access idea: the must-know first
  const [photo, setPhoto] = useState<Spot | null>(null);
  const docs = p.docs ?? [];
  const groups = quickGroups(p.spots);
  const contacts = sortContacts(p.contacts);
  const details = detailRows(p.details);
  // Fits its own width (the command-view divider can make this side narrow), not the screen's.
  const [w, setW] = useState(600);
  const narrow = w < 460;
  return (
    <View style={{ gap: narrow ? S.sm : S.block }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Text style={{ color: C.text, fontFamily: F.display, fontSize: narrow ? 20 : 24, flexShrink: 1 }} numberOfLines={2}>{p.name}</Text>
          {p.status === 'approved' ? <Pill tone="ok" label="Approved" icon="check" /> : <Pill tone="recall" label="Draft" icon="warn" />}
        </View>
        <Muted>{[kindLabel(p.kind), p.address, ownerName(p) && `by ${ownerName(p)}`, p.approved_at && `reviewed ${new Date(p.approved_at).toLocaleDateString()}`].filter(Boolean).join(' · ')}</Muted>
      </View>

      <TabBar label="Preplan" value={tab} onChange={setTab} tabs={[
        { key: 'quick', label: 'Quick view', icon: 'power' },
        { key: 'contacts', label: `Contacts${contacts.length ? ` ${contacts.length}` : ''}`, icon: 'phone' },
        ...(details.length ? [{ key: 'details' as const, label: 'Site', icon: 'pin' as const }] : []),
        { key: 'notes', label: 'Notes', icon: 'doc' },
        ...(docs.length ? [{ key: 'docs' as const, label: `PDFs ${docs.length}`, icon: 'book' as const }] : []),
      ]} />

      {tab === 'contacts' && (contacts.length ? contacts.map((c, i) => {
        const tel = telHref(c.phone);
        return <Btn key={i} tone="hazmat" icon="phone" label={c.label} sub={c.role === 'liaison' ? `Site liaison · ${c.phone}` : c.phone} disabled={!tel} reason="Phone number isn't valid — tell your chief."
          onPress={() => tel && Linking.openURL(tel).catch(() => {})} />;
      }) : <Muted>No contacts in this preplan yet.</Muted>)}

      {tab === 'quick' && (groups.length ? groups.map((g) => (
        <View key={g.key} style={{ gap: 6 }}>
          <Text style={[st.label, { fontSize: 15 }]}>{`${g.label.toUpperCase()} · ${g.spots.length}`}</Text>
          {g.spots.map((s) => {
        const k = spotKind(s.kind);
        const sub = [k.label !== s.label ? k.label : '', s.note ?? ''].filter(Boolean).join(' · '); // never repeat the title
        // With a map beside it: tap the card = show that spot on the map; the camera button = its photo.
        const main = onSpot ? () => onSpot(s.lat, s.lng, s.id) : () => setPhoto(s);
        return (
          <View key={s.id} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', borderWidth: 2, borderColor: C.line, borderRadius: 10, padding: narrow ? 4 : 6 }}>
            <Pressable onPress={main} accessibilityRole="button"
              accessibilityLabel={`${k.label}: ${s.label}${s.note ? `, ${s.note}` : ''}. ${onSpot ? 'Show on map' : s.photo ? 'Show photo' : 'No photo'}`}
              style={({ pressed }) => ({ flex: 1, minHeight: 52, flexDirection: 'row', gap: narrow ? 8 : 10, alignItems: 'center', borderRadius: 8, paddingHorizontal: 4, backgroundColor: pressed ? C.surface2 : 'transparent' })}>
              <View style={{ minWidth: 48, alignItems: 'center', paddingVertical: 3, paddingHorizontal: 4, borderRadius: k.group === 'water' ? 20 : 6, borderWidth: 2, borderColor: k.color, backgroundColor: '#000' }}>
                <Text style={{ color: k.color, fontFamily: F.black, fontSize: 17 }} numberOfLines={1}>{k.sym}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[st.body, { fontWeight: '700' }]} numberOfLines={2}>{s.label}</Text>
                {!!sub && <Muted>{sub}</Muted>}
              </View>
              {!!onSpot && <Icon name="target" size={22} />}
            </Pressable>
            {!!onSpot && !!s.photo && (
              <Pressable onPress={() => setPhoto(s)} accessibilityRole="button" accessibilityLabel={`Photo of ${s.label}`}
                style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.surface2 : C.surface })}>
                <Icon name="cam" size={22} />
              </Pressable>
            )}
            {!onSpot && !!s.photo && <Icon name="cam" size={22} />}
          </View>
        );
          })}
        </View>
      )) : <Muted>No spots marked yet.</Muted>)}

      {tab === 'details' && DETAIL_GROUPS.map((g) => {
        const rows = details.filter((d) => d.group === g.key);
        return rows.length ? (
          <View key={g.key} style={{ gap: 4 }}>
            <Text style={[st.label, { fontSize: 15 }]}>{g.label.toUpperCase()}</Text>
            {rows.map((d) => <Text key={d.key} style={st.body}><Text style={{ fontWeight: '700' }}>{d.label}: </Text>{d.value}</Text>)}
          </View>
        ) : null;
      })}

      {tab === 'notes' && (p.notes.trim()
        ? <Text style={[st.body, { lineHeight: 26 }]}>{p.notes}</Text>
        : <Muted>No notes in this preplan.</Muted>)}

      {tab === 'docs' && docs.map((d) => (
        <Btn key={d.path} tone="outline" icon="book" label={d.label || 'Preplan PDF'} sub={sizeLabel(d.bytes)}
          onPress={() => r.push(`/preplan/pdf?path=${encodeURIComponent(d.path)}&bytes=${d.bytes}&title=${encodeURIComponent(d.label || p.name)}`)} />
      ))}

      <SpotPhoto spot={photo} onClose={() => setPhoto(null)} />
      <Muted>{`Department preplan — verify on scene. Updated ${new Date(p.updated_at).toLocaleDateString()}.`}</Muted>
    </View>
  );
}
