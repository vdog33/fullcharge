// One preplan: site map with every marked spot | Contacts · Shut-offs · Notes.
// iPad landscape: map left, info right. Phone: map on top.
// Primary: Open in command (live map + this preplan in the cut sheet's place). Chiefs: Approve (secondary), Edit, Delete.
import React, { useCallback, useRef, useState } from 'react';
import { Alert, ScrollView, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import MapView from 'react-native-maps';
import { Btn, Muted, Notice } from '../../src/components/ui';
import { PreplanPanel } from '../../src/components/PreplanPanel';
import { SpotPhoto } from '../../src/components/SpotPhoto';
import { PreplanMarks } from '../../src/components/PreplanMarks';
import { approvePreplan, canEditPreplan, deletePreplan, getPreplan } from '../../src/lib/preplans';
import { closeUp, markLevel, Preplan, Spot } from '../../src/lib/preplans-core';
import { regionFor } from '../../src/lib/geo';
import { C, S } from '../../src/theme';

export default function PreplanPage() {
  const r = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height } = useWindowDimensions();
  const wide = width >= 700 && width > height;
  const [p, setP] = useState<Preplan | null | undefined>(undefined);
  const [chief, setChief] = useState(false);
  const [err, setErr] = useState('');
  const map = useRef<MapView>(null);
  const [photo, setPhoto] = useState<Spot | null>(null);
  const [latDelta, setLatDelta] = useState(0.004);
  const [mapPx, setMapPx] = useState(0); // map height on screen → which spots have room for a tag
  const [focusSpot, setFocusSpot] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    getPreplan(id).then((x) => { setP(x); if (x) canEditPreplan(x).then(setChief).catch(() => {}); });
  }, [id]));

  if (p === undefined) return <View style={{ flex: 1, backgroundColor: C.bg, padding: S.md }}><Muted>Loading…</Muted></View>;
  if (!p) return <View style={{ flex: 1, backgroundColor: C.bg, padding: S.md }}><Notice tone="info" title="Not found">This preplan was removed or isn't in your zones.</Notice></View>;

  const goTo = (lat: number, lng: number, id?: string) => { setFocusSpot(id ?? null); map.current?.animateToRegion(regionFor({ lat, lng }, 40), 400); };
  const mapView = (
    <View style={{ height: wide ? undefined : Math.max(260, height * 0.38), flex: wide ? 1 : undefined, borderRadius: 10, overflow: 'hidden' }}
      onLayout={(e) => setMapPx(Math.round(e.nativeEvent.layout.height))}>
      <MapView ref={map} style={{ flex: 1 }} mapType="hybrid" initialRegion={regionFor(p, 150)} rotateEnabled={false} pitchEnabled={false}
        showsPointsOfInterest={false} userInterfaceStyle="dark" showsUserLocation onRegionChangeComplete={(rg) => setLatDelta(rg.latitudeDelta)}>
        <PreplanMarks list={[p]} detailId={p.id} level={markLevel(latDelta)} onSpot={(s) => { setFocusSpot(s.id); setPhoto(s); }}
          pxPerDegLat={mapPx && latDelta > 0 ? mapPx / latDelta : undefined} focusSpot={focusSpot} close={closeUp(latDelta)} />
      </MapView>
      <SpotPhoto spot={photo} onClose={() => setPhoto(null)} />
    </View>
  );
  const actions = (
    <View style={{ gap: S.sm }}>
      <Btn big tone="red" icon="target" label="Open in command" sub="Live map + this preplan side by side" onPress={() => r.push(`/command?preplan=${p.id}`)} />
      {chief && p.status === 'draft' && (
        <Btn tone="hazmat" icon="check" label="Approve — show it on scene" sub="You've checked every spot, number and note"
          onPress={async () => { try { await approvePreplan(p.id); setP(await getPreplan(p.id)); } catch (e) { setErr((e as Error).message); } }} />
      )}
      {chief && <Btn tone="outline" icon="doc" label="Edit" sub={p.status === 'approved' ? 'Goes back to draft until approved again' : undefined} onPress={() => r.push(`/preplan/edit?id=${p.id}`)} />}
      {!!err && <Notice tone="danger">{err}</Notice>}
    </View>
  );
  const del = chief ? (
    <Btn tone="danger" size="sm" icon="x" label="Delete preplan" onPress={() => Alert.alert('Delete this preplan?', `${p.name} comes off every device in the zone.`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { try { await deletePreplan(p.id); r.back(); } catch (e) { setErr((e as Error).message); } } },
    ])} />
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: p.name }} />
      {wide ? (
        <View style={{ flex: 1, flexDirection: 'row', gap: S.md, padding: S.md }}>
          {mapView}
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: S.block, paddingBottom: 40 }}>
            {actions}
            <PreplanPanel p={p} onSpot={goTo} />
            {del}
          </ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: S.block, padding: S.md, paddingBottom: 40 }}>
          {mapView}
          {actions}
          <PreplanPanel p={p} onSpot={goTo} />
          {del}
        </ScrollView>
      )}
    </View>
  );
}
