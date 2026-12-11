import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Bullets, Label, Muted, Notice, Seg } from './ui';
import { ergFile, fetchErg, haveErg } from '../lib/erg-pdfs';
import type { ErgCheck } from '../lib/chem-guide';
import { GUIDE_147_SECTIONS } from '../data/content';
import { C } from '../theme';

/** The DOT ERG guide page itself, shown in place (command view's ERG pane) — no "open the PDF" button.
 *  Picks the right guide for the vehicle (hydrogen 115, NiMH 171, lithium-metal 138, else 147); two guides → a switch.
 *  The guide pages are built into the app, so this works offline from the first open. (If one ever isn't, it
 *  downloads with signal; no signal → Guide 147 falls back to its built-in text.) */
export function DotErgInline({ check, height }: { check: ErgCheck; height: number }) {
  const opts = check.guides.map((g) => `Guide ${g}`);
  const [pick, setPick] = useState(opts[0]);
  const key = (opts.includes(pick) ? pick : opts[0]).replace('Guide ', '');
  const [uri, setUri] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'fail'>('loading');

  useEffect(() => {
    let live = true;
    setState('loading'); setUri(null);
    (async () => {
      const ok = (await haveErg(key)) || (await fetchErg(key)); // fetch keeps a copy for next time
      if (!live) return;
      if (ok) { setUri(ergFile(key)); setState('ok'); } else setState('fail');
    })();
    return () => { live = false; };
  }, [key]);

  return (
    <View style={{ gap: 8 }}>
      {check.tone !== 'none' && <Notice tone={check.tone === 'danger' ? 'danger' : 'warn'} title={check.title}>{check.text}</Notice>}
      {opts.length > 1 && <Seg label="ERG guide" options={opts} value={pick} onChange={setPick} />}
      {state === 'loading' && <View style={{ height, justifyContent: 'center' }}><ActivityIndicator color={C.text} /></View>}
      {state === 'ok' && uri && (
        <View style={{ height, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff' }}>
          <WebView source={{ uri }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={uri} nestedScrollEnabled style={{ flex: 1, backgroundColor: '#fff' }} />
        </View>
      )}
      {state === 'fail' && (key === '147' ? (
        <View style={{ gap: 8 }}>
          <Muted>Guide 147 PDF isn't on this device and there's no signal — built-in Guide 147 text:</Muted>
          {GUIDE_147_SECTIONS.map((g) => <View key={g.h} style={{ gap: 4 }}><Label>{g.h}</Label><Bullets items={g.lines} size={17} /></View>)}
        </View>
      ) : (
        <Notice tone="warn" title={`Guide ${key} isn't on this device`}>No signal to get it. Downloads → ERG guides saves all of them at once.</Notice>
      ))}
    </View>
  );
}
