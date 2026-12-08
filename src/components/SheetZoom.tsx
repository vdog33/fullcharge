// The manufacturer rescue sheet, full size, pinch to zoom (iOS native zoom, up to 6×). Used in command view.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, View } from 'react-native';
import { Guide } from '../lib/match-core';
import { SheetPage, sheetPageUris } from '../lib/packs';
import { C, S } from '../theme';

export function SheetZoom({ guides, height, freeze, label }: { guides: Guide[]; height: number; freeze?: boolean; label?: string }) {
  const [loaded, setLoaded] = useState(0);
  const sheet = guides.find((g) => g.docType === 'rescue_sheet' && g.images) ?? guides.find((g) => g.images);
  const [pages, setPages] = useState<SheetPage[]>([]);
  const [W, setW] = useState(0);
  // While the divider is being dragged, keep the picture's size (no zoom jump); fit the new width on release.
  const lastW = useRef(0);
  useEffect(() => { if (!freeze && lastW.current && lastW.current !== W) setW(lastW.current); }, [freeze]);
  useEffect(() => { setPages([]); setLoaded(0); if (sheet) sheetPageUris(sheet).then(setPages).catch(() => setPages([])); }, [sheet?.key]);
  if (!sheet) return <Text style={{ color: C.muted, fontSize: 16 }}>No picture of this cut sheet on the phone — open the full page for the PDF.</Text>;
  return (
    <View style={{ height, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff' }} onLayout={(e) => { lastW.current = Math.round(e.nativeEvent.layout.width); if (!freeze) setW(lastW.current); }}>
      {/* No centerContent: on iOS it can open a tall page scrolled to its middle, showing a blank top until tapped.
          Always open at the top of page 1. */}
      <ScrollView key={`z${W}`} maximumZoomScale={6} minimumZoomScale={1} bouncesZoom pinchGestureEnabled
        contentOffset={{ x: 0, y: 0 }} contentContainerStyle={{ gap: S.sm }}>
        {W > 0 && pages.map((p, i) => (
          <Image key={p.uri} source={{ uri: p.uri }} style={{ width: W, height: (W * p.h) / p.w }} resizeMode="contain"
            onLoadEnd={() => setLoaded((n) => n + 1)}
            accessible accessibilityRole="image" accessibilityLabel={`${label ?? 'Rescue sheet'}, page ${i + 1} of ${pages.length}. Pinch to zoom.`} />
        ))}
      </ScrollView>
      {(W === 0 || loaded < Math.min(1, pages.length) || !pages.length) && (
        <ActivityIndicator color={C.bg} size="large" style={{ position: 'absolute', top: Math.min(height / 2, 120), alignSelf: 'center' }}
          accessibilityLabel="Loading the rescue sheet" />
      )}
      <View pointerEvents="none" style={{ position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
        <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>Pinch to zoom</Text>
      </View>
    </View>
  );
}
