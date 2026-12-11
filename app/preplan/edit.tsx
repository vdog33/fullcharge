// Chief's preplan editor — built so a chief can do it without calling anyone, at the desk or walking the site:
// 1) name it, 2) put the site on the map, 3) mark spots — tap the map, OR stand at the spot and tap
//    "Mark where I'm standing" (GPS) and take the photo right there (e.g. the high-energy shut-off),
// 4) add contacts and notes, 5) Save. Saved preplans are drafts until a chief taps Approve on the preplan page.
// Primary action: Save draft. Field marking (yellow) is secondary.
import React, { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import MapView from 'react-native-maps';
import { Btn, Chips, H2, Input, Muted, Notice } from '../../src/components/ui';
import { SitePin, SpotPin } from '../../src/components/PreplanMarks';
import { getPreplan, savePreplan } from '../../src/lib/preplans';
import { checkPreplan, Contact, DETAIL_FIELDS, DETAIL_GROUPS, DETAIL_MAX, DETAILS_LIVE, Media, newSpotId, PREPLAN_KINDS, PreplanDetails, PreplanKind, Spot, SPOT_KINDS, SpotKind, spotKind } from '../../src/lib/preplans-core';
import { lastFix, quickFix, sharpen } from '../../src/lib/here';
import { addSpotPhoto, localUri, removeMedia } from '../../src/lib/preplan-media';
import { LatLng, regionFor } from '../../src/lib/geo';
import { C, F, S } from '../../src/theme';

type Mode = 'site' | SpotKind;

export default function PreplanEdit() {
  const r = useRouter();
  // owner = "department:<id>" (normal) or "zone:<id>" (open beta zone only)
  const { id, owner } = useLocalSearchParams<{ id?: string; owner?: string }>();
  const { width, height } = useWindowDimensions();
  const wide = width >= 700 && width > height;
  const map = useRef<MapView>(null);

  const [deptId, setDeptId] = useState<string | null>(owner?.startsWith('department:') ? owner.slice(11) : null);
  const [groupId, setGroupId] = useState<string | null>(owner?.startsWith('zone:') ? owner.slice(5) : null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PreplanKind>('target_hazard');
  const [address, setAddress] = useState('');
  const [site, setSite] = useState<LatLng | null>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [details, setDetails] = useState<PreplanDetails>({});
  const [notes, setNotes] = useState('');
  const [mode, setMode] = useState<Mode>('site');
  const [start, setStart] = useState<LatLng | null>(lastFix());
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [pid, setPid] = useState<string | undefined>(id); // set after the first save (photos need it)
  const [docs, setDocs] = useState<Media[]>([]);
  const [gps, setGps] = useState('');
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);

  useEffect(() => {
    if (id) getPreplan(id).then((p) => {
      if (p) {
        setDeptId(p.department_id ?? null); setGroupId(p.group_id ?? null); setName(p.name); setKind(p.kind); setAddress(p.address); setSite({ lat: p.lat, lng: p.lng });
        setSpots(p.spots); setContacts(p.contacts); setDetails(p.details ?? {}); setNotes(p.notes); setDocs(p.docs ?? []); setStart({ lat: p.lat, lng: p.lng }); setMode('elec_shutoff');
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

  /** Save the draft (quietly, without leaving) — photos need the preplan to exist first. */
  async function saveDraft(overrides: { spots?: Spot[]; site?: LatLng } = {}): Promise<string | null> {
    const at = overrides.site ?? site;
    const draft = { name, kind, address, lat: at?.lat ?? 0, lng: at?.lng ?? 0, notes, spots: overrides.spots ?? spots, contacts, docs, details };
    const bad = checkPreplan(draft);
    setProblems(bad);
    if (bad.length) return null;
    if (!deptId && !groupId) { setProblems(['No department picked — open Preplans from the menu and tap Add.']); return null; }
    const p = await savePreplan({ ...draft, id: pid, department_id: deptId, group_id: groupId });
    setPid(p.id);
    return p.id;
  }
  async function save() {
    setBusy(true);
    try { const done = await saveDraft(); if (done) r.replace(`/preplan/${done}`); }
    catch (e) { setProblems([(e as Error).message]); }
    setBusy(false);
  }

  // ---- In the field: stand at the spot, mark it by GPS, take its photo ----
  async function markHere() {
    setGps('Getting a GPS fix — hold still…');
    const f = await sharpen(12000).catch(() => null);
    if (!f) { setGps('No GPS fix — step outside or tap the map instead.'); return; }
    setGps(f.acc ? `Marked · GPS ±${Math.round(f.acc * 3.28084)} ft${f.acc > 15 ? ' — drag the pin if it is off' : ''}` : 'Marked');
    const at = { lat: f.lat, lng: f.lng };
    map.current?.animateToRegion(regionFor(at, 40), 400);
    if (mode === 'site' || !site) { setSite(at); setMode('elec_shutoff'); return; }
    const spot: Spot = { id: newSpotId(), kind: mode, label: spotKind(mode).label, lat: at.lat, lng: at.lng };
    const next = [...spots, spot];
    setSpots(next);
    await takePhoto(spot.id, true, next);
  }
  async function takePhoto(spotId: string, fromCamera: boolean, list = spots) {
    setPhotoBusy(spotId);
    try {
      const preplanId = pid ?? (await saveDraft({ spots: list }));
      if (!preplanId) { setPhotoBusy(null); return; }
      const m = await addSpotPhoto(preplanId, spotId, fromCamera);
      if (m) {
        const old = list.find((s) => s.id === spotId)?.photo;
        const withPhoto = list.map((s) => (s.id === spotId ? { ...s, photo: m } : s));
        setSpots(withPhoto);
        await saveDraft({ spots: withPhoto }); // the photo is saved with the preplan straight away
        if (old) removeMedia(old.path);
      }
    } catch (e) { setProblems([(e as Error).message]); }
    setPhotoBusy(null);
  }

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg, padding: S.md }}><Muted>Loading…</Muted></View>;

  const hint = mode === 'site' ? 'Tap the map where the site is' : `Tap the map to drop: ${spotKind(mode).label}`;
  const mapBox = start || site ? (
    <View style={{ height: wide ? undefined : Math.max(220, height * 0.36), flex: wide ? 1 : undefined, borderRadius: 10, overflow: 'hidden' }}>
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
      <Btn tone="hazmat" icon="loc" label={mode === 'site' || !site ? "Mark the site where I'm standing" : `Mark ${spotKind(mode).short} where I'm standing`}
        sub={!wide ? undefined : mode === 'site' || !site ? 'Uses GPS' : 'Uses GPS, then opens the camera for its photo'} onPress={markHere} />
      {!!gps && <Text style={{ color: C.hazmat, fontWeight: '700', fontSize: 17 }}>{gps}</Text>}
      {wide && <Muted>At the desk: tap the map instead. Drag a pin to fine-tune it.</Muted>}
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
          {s.photo && <Image source={{ uri: localUri(s.photo.path) }} style={{ width: '100%', height: 180, borderRadius: 8, backgroundColor: '#000' }} resizeMode="contain" accessibilityLabel={`Photo: ${s.label}`} />}
          <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
            <View style={{ flexGrow: 1, flexBasis: 160 }}>
              <Btn tone="neutral" accent="yellow" icon="cam" label={photoBusy === s.id ? 'Saving photo…' : s.photo ? 'Retake photo' : 'Take photo'} disabled={!!photoBusy} reason="Saving the last photo…"
                onPress={() => takePhoto(s.id, true)} />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 160 }}>
              <Btn tone="outline" icon="img" label="From library" disabled={!!photoBusy} reason="Saving the last photo…" onPress={() => takePhoto(s.id, false)} />
            </View>
          </View>
          <Btn tone="danger" size="sm" icon="x" label="Remove this spot" onPress={() => { if (s.photo) removeMedia(s.photo.path); setSpots((l) => l.filter((x) => x.id !== s.id)); }} />
        </View>
      ))}

      <H2 sub="Roles, not personal names — e.g. 'Control room 24/7'." icon="phone">Contacts {contacts.length}</H2>
      {contacts.map((c, i) => (
        <View key={i} style={{ gap: S.sm, borderWidth: 2, borderColor: C.line, borderRadius: 10, padding: 10 }}>
          <Input label="Who" value={c.label} onChangeText={(t) => setContact(i, { label: t })} placeholder="e.g. Facility control room 24/7" />
          <Input label="Phone" value={c.phone} onChangeText={(t) => setContact(i, { phone: t })} placeholder="(760) 555-0100" keyboardType="phone-pad" />
          <Chips label="Role" options={[{ key: 'liaison', label: 'Site liaison (knows how the site runs)' }, { key: '', label: 'Other contact' }]}
            value={c.role ?? ''} onChange={(k) => setContact(i, { role: k === 'liaison' ? 'liaison' : undefined })} />
          <Btn tone="danger" size="sm" icon="x" label="Remove this contact" onPress={() => setContacts((l) => l.filter((_x, j) => j !== i))} />
        </View>
      ))}
      {contacts.length < 12 && <Btn tone="outline" icon="plus" label="Add a contact" onPress={() => setContacts((l) => [...l, { label: '', phone: '' }])} />}

      {/* Site details in NFPA 1620's groups — off until migration 0017 is on the live database. */}
      {DETAILS_LIVE && <>
        <H2 sub="Short answers, NFPA preplan groups. Leave blank what doesn't apply." icon="pin">Site details</H2>
        {DETAIL_GROUPS.filter((g) => g.key !== 'bess' || kind === 'bess' || kind === 'charging').map((g) => (
          <View key={g.key} style={{ gap: S.sm }}>
            <Muted>{g.label}</Muted>
            {DETAIL_FIELDS.filter((f) => f.group === g.key).map((f) => 'options' in f
              ? <Chips key={f.key} label={f.label} options={f.options.map((o) => ({ key: o, label: o }))} value={details[f.key]}
                  onChange={(o) => setDetails((d) => ({ ...d, [f.key]: d[f.key] === o ? '' : o }))} />
              : <Input key={f.key} label={f.label} value={details[f.key] ?? ''} maxLength={DETAIL_MAX} onChangeText={(t) => setDetails((d) => ({ ...d, [f.key]: t }))} />)}
          </View>
        ))}
      </>}

      <H2 sub="What crews need on arrival. Your words — shown as written." icon="doc">Notes</H2>
      <Input label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Access, hazards, water supply, who meets you…" />

      {problems.length > 0 && <Notice tone="danger" title="Before saving">{problems.join('\n')}</Notice>}
      <Btn big tone="red" icon="check" label={busy ? 'Saving…' : 'Save draft'} disabled={busy} reason="Saving…"
        sub="Drafts don't show on scene until a chief approves" onPress={save} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: pid ? 'Edit preplan' : 'New preplan' }} />
      {wide ? (
        <View style={{ flex: 1, flexDirection: 'row', gap: S.md, padding: S.md }}>
          <View style={{ flex: 1, gap: S.sm }}>{mapBox}{marking}</View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled">{form}</ScrollView>
        </View>
      ) : (
        // iPhone: map + "Mark where I'm standing" stay pinned at the top (walking the site, one hand);
        // the form scrolls underneath, and the keyboard never covers the field you're typing in.
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
          <View style={{ paddingHorizontal: S.md, paddingTop: S.sm, gap: S.sm }}>{mapBox}{marking}</View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: S.block, padding: S.md, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            {form}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}
