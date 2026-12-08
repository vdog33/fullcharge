// Preplan marks on a map: the site pin plus each spot the chief marked (shut-offs, chargers, batteries, Knox…).
// Put it inside a react-native-maps MapView (ZoneMap takes it as children). Every pin carries its words, never colour alone.
import React from 'react';
import { Text, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { Preplan, spotKind, Spot } from '../lib/preplans-core';
import { Icon } from './Icon';
import { C, F } from '../theme';

export function SpotPin({ spot, big, onPress, draggable, onDragEnd }: {
  spot: Spot; big?: boolean; onPress?: () => void; draggable?: boolean; onDragEnd?: (lat: number, lng: number) => void;
}) {
  const k = spotKind(spot.kind);
  return (
    <Marker coordinate={{ latitude: spot.lat, longitude: spot.lng }} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={false}
      onPress={onPress} draggable={draggable}
      onDragEnd={onDragEnd ? (e) => { const c = e.nativeEvent.coordinate; onDragEnd(c.latitude, c.longitude); } : undefined}
      accessibilityLabel={`${k.label}: ${spot.label}${spot.photo ? ' — tap for photo' : ''}`}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: '#000', borderWidth: 2, borderColor: k.color }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: k.color, fontFamily: F.narrowBold, fontSize: big ? 17 : 15 }}>{k.short}</Text>
            {!!spot.photo && <Icon name="cam" size={14} color={k.color} />}
          </View>
          {big && !!spot.label && <Text style={{ color: C.text, fontSize: 15, maxWidth: 160 }} numberOfLines={1}>{spot.label}</Text>}
        </View>
        <View style={{ width: 2, height: 8, backgroundColor: k.color }} />
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: k.color, borderWidth: 1, borderColor: '#000' }} />
      </View>
    </Marker>
  );
}

/** Site pin: the preplan's name in a yellow-edged tag. */
export function SitePin({ p, onPress }: { p: Pick<Preplan, 'lat' | 'lng' | 'name'>; onPress?: () => void }) {
  return (
    <Marker coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={false} onPress={onPress}
      accessibilityLabel={`Preplan: ${p.name}`}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: C.hazmat }}>
          <Text style={{ color: C.hazmatText, fontFamily: F.display, fontSize: 15 }}>PREPLAN</Text>
          <Text style={{ color: C.hazmatText, fontWeight: '700', fontSize: 15, maxWidth: 180 }} numberOfLines={1}>{p.name}</Text>
        </View>
        <View style={{ width: 3, height: 10, backgroundColor: C.hazmat }} />
      </View>
    </Marker>
  );
}

/** Everything for a list of preplans. `detail` = show each spot's label too (the preplan you're working). */
export function PreplanMarks({ list, detailId, onOpen, onSpot }: { list: Preplan[]; detailId?: string | null; onOpen?: (p: Preplan) => void; onSpot?: (s: Spot, p: Preplan) => void }) {
  return (
    <>
      {list.map((p) => (
        <React.Fragment key={p.id}>
          <SitePin p={p} onPress={onOpen ? () => onOpen(p) : undefined} />
          {p.spots.map((s) => <SpotPin key={`${p.id}-${s.id}`} spot={s} big={p.id === detailId} onPress={onSpot ? () => onSpot(s, p) : undefined} />)}
        </React.Fragment>
      ))}
    </>
  );
}
