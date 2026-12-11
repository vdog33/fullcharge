import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router } from 'expo-router';
import { WebView } from 'react-native-webview';
import NetInfo from '@react-native-community/netinfo';
import * as FS from 'expo-file-system/legacy';
import { Btn, Muted, Notice, Seg, st } from './ui';
import { SheetZoom } from './SheetZoom';
import { getVehicle, pdfUrl } from '../data/catalog';
import { cachedGuidePdf, cachedPdf, guideRemoteUrl } from '../lib/packs';
import type { Guide } from '../lib/match-core';
import { C } from '../theme';

type Src = { mode: 'loading' } | { mode: 'pdf'; uri: string; local: boolean } | { mode: 'images'; g: Guide } | { mode: 'none'; why: 'offline' | 'failed' | 'missing' };

/** ERG tab: the manufacturer's full guide itself, right in the tab — no extra "open" button.
 *  More than one guide (model years) → a year switch above it; the newest shows first. */
export function ErgInline({ guides, vehicleId, height }: { guides: Guide[]; vehicleId?: string; height: number }) {
  const full = guides.filter((g) => g.docType !== 'rescue_sheet')
    .sort((a, b) => (b.yearFrom ?? 0) - (a.yearFrom ?? 0) || (b.yearTo ?? 9999) - (a.yearTo ?? 9999));
  const v = !full.length && vehicleId ? getVehicle(vehicleId) : undefined; // hand-entered vehicle: its own linked ERG
  const labels = full.map((g, i) => g.years || `Guide ${i + 1}`);
  const [pick, setPick] = useState(labels[0] ?? '');
  const g = full[Math.max(0, labels.indexOf(pick))];
  const [src, setSrc] = useState<Src>({ mode: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    const set = (s: Src) => { if (live) setSrc(s); };
    setSrc({ mode: 'loading' });
    (async () => {
      if (g?.images) return set({ mode: 'images', g }); // cut sheet pulled from a guide: page pictures, already offline
      const local = g ? await cachedGuidePdf(g.key) : v ? await cachedPdf(v.id) : null;
      if (local) return set({ mode: 'pdf', uri: local, local: true });
      const remote = g ? guideRemoteUrl(g) : v?.erg_pdf_url ? pdfUrl(v.erg_pdf_url) : '';
      if (!remote) return set({ mode: 'none', why: 'missing' });
      const net = await NetInfo.fetch();
      if (net.isConnected === false) return set({ mode: 'none', why: 'offline' });
      set({ mode: 'pdf', uri: remote, local: false });
    })();
    return () => { live = false; if (timer.current) clearTimeout(timer.current); };
  }, [g?.key, v?.id]);

  if (!g && !v) return <Notice tone="info" title="No full guide for this model">Only the rescue sheet was published. It's on the Cut tab.</Notice>;
  const fail = () => setSrc({ mode: 'none', why: 'failed' });
  const title = g ? `${g.make} ${g.model}${g.years ? ` · ${g.years}` : ''}` : `${v!.make} ${v!.model}`;

  return (
    <View style={{ gap: 8 }}>
      {labels.length > 1 && <Seg label="Model years" options={labels} value={pick} onChange={setPick} />}
      <Text style={st.label}>{`Manufacturer emergency response guide · ${title}`}</Text>
      {src.mode === 'loading' && <View style={{ height, justifyContent: 'center' }}><ActivityIndicator color={C.text} /></View>}
      {src.mode === 'images' && <SheetZoom guides={[src.g]} height={height} label={`${title} guide`} />}
      {src.mode === 'pdf' && (
        <>
          <View style={{ height, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff' }}>
            <WebView
              source={{ uri: src.uri }}
              originWhitelist={['*']}
              allowingReadAccessToURL={src.local ? `${FS.documentDirectory}packs/` : undefined}
              allowFileAccess
              nestedScrollEnabled
              style={{ flex: 1, backgroundColor: '#fff' }}
              onLoadStart={() => { if (!src.local) timer.current = setTimeout(fail, 20000); }}
              onLoadEnd={() => { if (timer.current) clearTimeout(timer.current); }}
              onError={fail}
              onHttpError={(e) => { if (e.nativeEvent.statusCode >= 400) fail(); }}
            />
          </View>
          <Muted>{src.local ? 'On this device — works offline. Pinch to zoom.' : 'Live — needs signal. Download "All full ERGs" in Downloads to have it offline.'}</Muted>
        </>
      )}
      {src.mode === 'none' && (
        <Notice tone="warn" title={src.why === 'offline' ? 'No signal, and this guide is not on the device' : src.why === 'failed' ? "The guide didn't open" : 'No guide file for this model'}
          action={src.why !== 'missing' ? <Btn size="sm" tone="outline" icon="cloud" label="Downloads" onPress={() => router.push('/settings/downloads')} /> : undefined}>
          {src.why === 'missing' ? 'Use the rescue sheet on the Cut tab.' : 'Get the "All full ERGs" pack so it opens with no signal. The rescue sheet is on the Cut tab.'}
        </Notice>
      )}
    </View>
  );
}
