// Tap a spot on the map (or in the list): full-screen view of the department's photo of it — pinch to zoom.
// Works offline when the photo was saved ahead (your map areas) or when this preplan is on your scene.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './Icon';
import { ensureMedia } from '../lib/preplan-media';
import { Spot, spotKind } from '../lib/preplans-core';
import { C, F, S } from '../theme';

export function SpotPhoto({ spot, onClose }: { spot: Spot | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'offline'>('loading');
  useEffect(() => {
    setUri(null);
    if (!spot) return;
    if (!spot.photo) { setState('none'); return; }
    setState('loading');
    ensureMedia(spot.photo).then((u) => { setUri(u); setState(u ? 'ok' : 'offline'); });
  }, [spot?.id, spot?.photo?.path]);
  if (!spot) return null;
  const k = spotKind(spot.kind);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: S.md }}>
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 2, borderColor: k.color }}>
            <Text style={{ color: k.color, fontFamily: F.narrowBold, fontSize: 17 }}>{k.short}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontFamily: F.display, fontSize: 20 }} numberOfLines={2}>{spot.label}</Text>
            {!!spot.note && <Text style={{ color: C.muted, fontSize: 17 }}>{spot.note}</Text>}
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close photo" hitSlop={10}
            style={{ minWidth: 64, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 2, borderColor: C.line }}>
            <Icon name="x" size={24} />
            <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }}>Close</Text>
          </Pressable>
        </View>
        {state === 'ok' && uri ? (
          <ScrollView maximumZoomScale={5} minimumZoomScale={1} centerContent contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={{ uri }} style={{ width, height: height - insets.top - 120 }} resizeMode="contain" accessibilityLabel={`Photo: ${spot.label}`} />
          </ScrollView>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: S.lg, gap: S.md }}>
            {state === 'loading' ? <ActivityIndicator size="large" color={C.text} /> : <Icon name="img" size={48} color={C.muted} />}
            <Text style={{ color: C.muted, fontSize: 18, textAlign: 'center' }}>
              {state === 'loading' ? 'Loading photo…' : state === 'none' ? 'No photo for this spot.' : 'Photo not saved on this iPad and no signal. It saves ahead when this site is inside your map areas (Setup).'}
            </Text>
          </View>
        )}
        <Text style={{ color: C.muted, fontSize: 15, textAlign: 'center', paddingBottom: insets.bottom + 8 }}>Department photo — verify on scene.</Text>
      </View>
    </Modal>
  );
}
