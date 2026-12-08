// Chief's preplan editor — built so a chief can do it without calling anyone:
// 1) name it, 2) tap the map where the site is, 3) pick a kind of spot and tap the map to drop it (drag to fine-tune),
// 4) add contacts and notes, 5) Save. Saved preplans are drafts until a chief taps Approve on the preplan page.
// Primary action: Save draft.
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import MapView from 'react-native-maps';
import { Btn, Chips, H2, Input, Muted, Notice } from '../../src/components/ui';
import { SitePin, SpotPin } from '../../src/components/PreplanMarks';
import { getPreplan, savePreplan } from '../../src/lib/preplans';
import { checkPreplan, Contact, newSpotId, PREPLAN_KINDS, PreplanKind, Spot, SPOT_KINDS, SpotKind, spotKind } from '../../src/lib/preplans-core';
import { lastFix, quickFix } from '../../src/lib/here';
import { LatLng, regionFor } from '../../src/lib/geo';
import { C, F, S } from '../../src/theme';

type Mode = 'site' | SpotKind;

export default function PreplanEdit() {
  const r = useRouter();
  const { id, group } = useLocalSearchParams<{ id?: string; group?: string }>();
  const { width, height } = useWindowDimensions();
  const wide = width >= 700 && width > height;
  const map = useRef<MapView>(null);

  const [groupId, setGroupId] = useState(group ?? '');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PreplanKind>('target_hazard');
  const [address, setAddress] = useState('');
  const [site, setSite] = useState<LatLng | null>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [notes, setNotes] = useState('');
  const [mode, setMode] = useState<Mode>('site');
  const [start, setStart] = useState<LatLng | null>(lastFix());
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!id);

  useEffect(() => {
    if (id) getPreplan(id).then((p) => {
      if (p) {
        setGroupId(p.group_id); setName(p.name); setKind(p.kind); setAddress(p.address); setSite({ lat: p.lat, lng: p.lng });
        setSpots(p.spots); setContacts(p.contacts); setNotes(p.notes); setStart({ lat: p.lat, lng: p.lng }); setMode('elec_shutoff');
      }
      setLoaded(true);
    });
    else quickFix().then((f) => { if (f && f !== 'denied') setStart((s) => s ?? f); }).catch(() => {});
  }, [id]);

  function tapMap(c: { latitude: number; longitude: number }) {
    const at = { lat: c.latitude, lng: c.longitude };
    if (mode === 'site') { setSite(at); setMode('elec_shutoff'); return; } // next tap drops the most-wanted spot
    setSpots((l) => [...l, { id: newSpotId(), kind: mode, label: spotKind(mode).label, lat: at.lat, lng: at.lng }]);
  }
  const setSpot = (sid: string, p: Partial<Spot>) => setSpots((l) => l.map((s) => (s.id === sid ? { ...s, ...p } : s)));
  const setContact = (i: number, p: Partial<Contact>) => setContacts((l) => l.map((c, j) => (j === i ? { ...c, ...p } : c)));

  async function save() {
    const draft = { name, kind, address, lat: site?.lat ?? 0, lng: site?.lng ?? 0, notes, spots, contacts };
    const bad = checkPreplan(draft);
    setProblems(bad);
    if (bad.length) return;
    if (!groupId) return setProblems(['No zone picked — open Preplans from the menu and tap Add.']);
    setBusy(true);
    try { const p = await savePreplan({ ...draft, id, group_id: groupId }); r.replace(`/preplan/${p.id}`); }
    catch (e) { setProblems([(e as Error).message]); }
    setBusy(false);
  }

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg, padding: S.md }}><Muted>Loading…</Muted></View>;

  const hint = mode === 'site' ? 'Tap the map where the site is' : `Tap the map to drop: ${spotKind(mode).label}`;
  const mapBox = start || site ? (
    <View style={{ height: wide ? undefined : Math.max(300, height * 0.42), flex: wide ? 1 : undefined, borderRadius: 10, overflow: 'hidden' }}>
      <MapView ref={map} style={{ flex: 1 }} mapType="hybrid" initialRegion={regionFor((site ?? start)!, 150)} rotateEnabled={false} pitchEnabled={false}
        showsPointsOfInterest={false} userInterfaceStyle="dark" showsUserLocation onPress={(e) => tapMap(e.nativeEvent.coordinate)}>
        {site && <SitePin p={{ ...site, name: name || 'Site' }} />}
        {spots.map((s) => <SpotPin key={s.id} spot={s} big draggable onDragEnd={(lat, lng) => setSpot(s.id, { lat, lng })} />)}
      </MapView>
      <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 8, right: 8, alignItems: 'center' }}>
        <Text style={{ color: C.hazmatText, backgroundColor: C.hazmat, fontWeight: '700', fontSize: 17, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, overflow: 'hidden' }}>{hint}</Text>
      </View>
    </View>
  ) : <Notice tone="info" title="Finding your location…">Or type the address below, then come back to the map.</Notice>;

  const marking = (
    <View style={{ gap: S.sm }}>
      <Chips label="What does a tap put on the map?" square value={mode} onChange={(k) => setMode(k as Mode)}
        options={[{ key: 'site', label: site ? 'Move the site pin' : 'The site' }, ...SPOT_KINDS.map((k) => ({ key: k.key, label: k.short === k.label ? k.label : `${k.short} · ${k.label}` }))]} />
      <Muted>Drag a pin to fine-tune it.</Muted>
    </View>
  );

  const form = (
    <View style={{ gap: S.block }}>
      <Input label="Name" placeholder="e.g. SDG&E Melrose" value={name} onChangeText={setName} />
      <Chips label="Kind" options={PREPLAN_KINDS.map((k) => ({ key: k.key, label: k.label }))} value={kind} onChange={(k) => setKind(k as PreplanKind)} />
      <Input label="Address (optional)" placeholder="Street, city" value={address} onChangeText={setAddress} />

      <H2 sub={spots.length ? 'Name each one the way your crews would say it.' : 'Pick a kind above, then tap the map.'} icon="power">Spots {spots.length}</H2>
      {spots.map((s, i) => (
        <View key={s.id} style={{ gap: S.sm, borderWidth: 2, borderColor: C.line, borderRadius: 10, padding: 10 }}>
          <Text style={{ color: spotKind(s.kind).color, fontFamily: F.narrowBold, fontSize: 17 }}>{i + 1}. {spotKind(s.kind).label}</Text>
          <Input label="Label" value={s.label} onChangeText={(t) => setSpot(s.id, { label: t })} placeholder="e.g. Main disconnect — east wall" />
          <Input label="Note (optional)" value={s.note ?? ''} onChangeText={(t) => setSpot(s.id, { note: t })} placeholder="e.g. Key in Knox box" />
          <Btn tone="danger" size="sm" icon="x" label="Remove this spot" onPress={() => setSpots((l) => l.filter((x) => x.id !== s.id))} />
        </View>
      ))}

      <H2 sub="Roles, not personal names — e.g. 'Control room 24/7'." icon="phone">Contacts {contacts.length}</H2>
      {contacts.map((c, i) => (
        <View key={i} style={{ gap: S.sm, borderWidth: 2, borderColor: C.line, borderRadius: 10, padding: 10 }}>
          <Input label="Who" value={c.label} onChangeText={(t) => setContact(i, { label: t })} placeholder="e.g. Facility control room 24/7" />
          <Input label="Phone" value={c.phone} onChangeText={(t) => setContact(i, { phone: t })} placeholder="(760) 555-0100" keyboardType="phone-pad" />
          <Btn tone="danger" size="sm" icon="x" label="Remove this contact" onPress={() => setContacts((l) => l.filter((_x, j) => j !== i))} />
        </View>
      ))}
      {contacts.length < 12 && <Btn tone="outline" icon="plus" label="Add a contact" onPress={() => setContacts((l) => [...l, { label: '', phone: '' }])} />}

      <H2 sub="What crews need on arrival. Your words — shown as written." icon="doc">Notes</H2>
      <Input label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Access, hazards, water supply, who meets you…" />

      {problems.length > 0 && <Notice tone="danger" title="Before saving">{problems.join('\n')}</Notice>}
      <Btn big tone="red" icon="check" label={busy ? 'Saving…' : 'Save draft'} disabled={busy} reason="Saving…"
        sub="Drafts don't show on scene until a chief approves" onPress={save} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: id ? 'Edit preplan' : 'New preplan' }} />
      {wide ? (
        <View style={{ flex: 1, flexDirection: 'row', gap: S.md, padding: S.md }}>
          <View style={{ flex: 1, gap: S.sm }}>{mapBox}{marking}</View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled">{form}</ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: S.block, padding: S.md, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {mapBox}{marking}{form}
        </ScrollView>
      )}
    </View>
  );
}
