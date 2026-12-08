// A preplan PDF — opened from the iPad's copy (no signal needed once it has been opened, or when its preplan was on
// your scene). First open with signal downloads and keeps it.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { WebView } from 'react-native-webview';
import { Muted, Notice } from '../../src/components/ui';
import { ensureMedia } from '../../src/lib/preplan-media';
import { C, S } from '../../src/theme';

export default function PreplanPdf() {
  const { path, bytes, title } = useLocalSearchParams<{ path: string; bytes?: string; title?: string }>();
  const [uri, setUri] = useState<string | null>(null);
  const [fail, setFail] = useState(false);
  useEffect(() => { ensureMedia({ path, bytes: Number(bytes) || 0 }).then((u) => (u ? setUri(u) : setFail(true))); }, [path]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: title || 'Preplan PDF' }} />
      {uri ? <WebView source={{ uri }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={uri} style={{ flex: 1, backgroundColor: '#fff' }} />
        : fail ? <View style={{ padding: S.lg }}><Notice tone="info" title="Not on this iPad yet">No signal, and this PDF hasn't been opened here before. It saves when you open it with signal, or when its preplan is on your scene.</Notice></View>
        : <View style={{ padding: S.lg, alignItems: 'center', gap: S.md }}><ActivityIndicator size="large" color={C.text} /><Muted>Opening…</Muted></View>}
    </View>
  );
}
