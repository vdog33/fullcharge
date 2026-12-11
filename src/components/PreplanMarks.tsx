// Preplan marks on a map: the site pin plus each spot the chief marked (shut-offs, chargers, batteries, Knox…).
// Put it inside a react-native-maps MapView (ZoneMap takes it as children). Every pin carries its words, never colour alone.
import React from 'react';
import { Text, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { labelSpots, MarkLevel, Preplan, sortSpots, spotKind, Spot } from '../lib/preplans-core';
import { Icon } from './Icon';
import { C, F } from '../theme';

/** A spot = its symbol: a letter or code in a shape (circle = water, square = everything else), NFPA 170 preplan style,
 *  never colour alone. `word` (zoomed right in, or the spot you picked): its short word beside the symbol. */
export function SpotPin({ spot, big, word, onPress, draggable, onDragEnd }: {
  spot: Spot; big?: boolean; word?: boolean; onPress?: () => void; draggable?: boolean; onDragEnd?: (lat: number, lng: number) => void;
}) {
  const k = spotKind(spot.kind);
  const round = k.group === 'water';
  const showWord = (word || big) && k.short !== k.sym;
  const symSize = k.sym.length <= 2 ? 18 : 15; // one or two letters bigger, codes (EPO, FDC) smaller
  return (
    <Marker coordinate={{ latitude: spot.lat, longitude: spot.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}
      onPress={onPress} draggable={draggable}
      onDragEnd={onDragEnd ? (e) => { const c = e.nativeEvent.coordinate; onDragEnd(c.latitude, c.longitude); } : undefined}
      accessibilityLabel={`${k.label}: ${spot.label}${spot.photo ? ' — tap for photo' : ''}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ minWidth: big ? 40 : 34, height: big ? 40 : 34, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center',
          borderRadius: round ? 20 : 6, backgroundColor: '#000', borderWidth: big ? 3 : 2, borderColor: k.color }}>
          <Text style={{ color: k.color, fontFamily: F.black, fontSize: symSize }}>{k.sym}</Text>
        </View>
        {showWord && (
          <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.8)' }}>
            <Text style={{ color: C.text, fontFamily: F.narrowBold, fontSize: 15 }}>{k.short}</Text>
          </View>
        )}
        {!!spot.photo && <Icon name="cam" size={14} color={k.color} />}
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

/** Zoomed out: one small yellow "P" per site — no words, no spots — so the big picture stays readable. */
export function SiteDot({ p, onPress }: { p: Pick<Preplan, 'lat' | 'lng' | 'name'>; onPress?: () => void }) {
  return (
    <Marker coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} onPress={onPress}
      accessibilityLabel={`Preplan: ${p.name}. Zoom in for details`}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.hazmat, borderWidth: 2, borderColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.hazmatText, fontFamily: F.black, fontSize: 15, lineHeight: 18 }}>P</Text>
      </View>
    </Marker>
  );
}

/** Block level: a small coloured dot per spot (still tappable for its photo), no words. */
export function SpotDot({ spot, onPress }: { spot: Spot; onPress?: () => void }) {
  const k = spotKind(spot.kind);
  return (
    <Marker coordinate={{ latitude: spot.lat, longitude: spot.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} onPress={onPress}
      accessibilityLabel={`${k.label}: ${spot.label}`}>
      <View style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: k.color, borderWidth: 2, borderColor: '#000' }} />
      </View>
    </Marker>
  );
}

/** Everything for a list of preplans, sized for the zoom (`level` from markLevel(latDelta)).
 *  `detailId` = the preplan you're working: its spots keep their tags a little further out, and its site tag is left off
 *  (its name is already in the panel beside the map). Tags only where there's room on screen (labelSpots) — crowded spots
 *  become coloured dots, still tappable. `pxPerDegLat` = map height px ÷ latitude shown; `focusSpot` keeps its tag. */
export function PreplanMarks({ list, detailId, onOpen, onSpot, level = 'full', pxPerDegLat, focusSpot, close }: {
  list: Preplan[]; detailId?: string | null; onOpen?: (p: Preplan) => void; onSpot?: (s: Spot, p: Preplan) => void; level?: MarkLevel;
  pxPerDegLat?: number; focusSpot?: string | null; /** zoomed right in (closeUp): symbols show their word too */ close?: boolean;
}) {
  return (
    <>
      {list.map((p) => {
        const detail = p.id === detailId;
        const lv: MarkLevel = detail && level === 'dots' ? 'full' : level;
        const open = onOpen ? () => onOpen(p) : undefined;
        if (lv === 'site') return <SiteDot key={p.id} p={p} onPress={open} />;
        const spots = sortSpots(p.spots);
        // Symbols are small (~36 pt): they need ~40 pt of room each; with words beside them, ~100.
        const box = close ? { boxW: 100, boxH: 40 } : { boxW: 40, boxH: 40 };
        const tagged = lv === 'full' ? (pxPerDegLat ? labelSpots(spots, pxPerDegLat, { ...box, always: focusSpot }) : new Set(spots.map((x) => x.id))) : new Set<string>();
        return (
          <React.Fragment key={p.id}>
            {!detail && <SitePin p={p} onPress={open} />}
            {spots.map((x) => tagged.has(x.id)
              ? <SpotPin key={`${p.id}-${x.id}`} spot={x} big={detail && x.id === focusSpot} word={close} onPress={onSpot ? () => onSpot(x, p) : undefined} />
              : <SpotDot key={`${p.id}-${x.id}`} spot={x} onPress={onSpot ? () => onSpot(x, p) : undefined} />)}
          </React.Fragment>
        );
      })}
    </>
  );
}
