// First open: the on-scene intro video, then Welcome → Responder Acknowledgment → Quick guide → Setup.
// Plays the bundled assets/video/intro.mp4 in a WebView (no extra video package): the file is copied once into
// the app's documents folder next to a tiny HTML page, which is the reliable way to let WKWebView play a local file.
// Skip is always on screen; any error just moves on to Welcome.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as FS from 'expo-file-system/legacy';
import { C, F } from '../src/theme';

const DIR = `${FS.documentDirectory}intro/`;
const VIDEO = `${DIR}intro-v4.mp4`; // bump the name when the video changes
const PAGE = `${DIR}intro.html`;
const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain;background:#000}</style></head>
<body><video id="v" src="intro-v4.mp4" playsinline webkit-playsinline autoplay preload="auto"></video>
<script>
const v=document.getElementById('v'), send=m=>window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(m);
v.addEventListener('ended',()=>send('ended')); v.addEventListener('error',()=>send('error'));
v.addEventListener('playing',()=>send('playing'));
// iOS can refuse autoplay with sound (e.g. Low Power Mode): fall back to muted so it still plays.
setTimeout(()=>{ if(v.paused){ v.muted=true; v.play().catch(()=>send('error')); send('muted'); } },1200);
</script></body></html>`;

async function prepare(): Promise<string> {
  await FS.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
  const have = await FS.getInfoAsync(VIDEO);
  if (!have.exists) {
    const src = Image.resolveAssetSource(require('../assets/video/intro.mp4')).uri;
    if (/^https?:/.test(src)) await FS.downloadAsync(src, VIDEO); // dev server
    else await FS.copyAsync({ from: src, to: VIDEO });           // app bundle (TestFlight / App Store)
  }
  await FS.writeAsStringAsync(PAGE, HTML);
  return PAGE;
}

export default function Intro() {
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const r = useRouter();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return; done.current = true;
    if (replay) r.canGoBack() ? r.back() : r.replace('/');
    else r.replace('/welcome');
  };
  useEffect(() => {
    prepare().then(setPage).catch(finish);
    const guard = setTimeout(finish, 70_000); // never get stuck here
    return () => clearTimeout(guard);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {page && (
        <WebView source={{ uri: page }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={DIR}
          allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} scrollEnabled={false} bounces={false}
          style={{ flex: 1, backgroundColor: '#000' }} containerStyle={{ backgroundColor: '#000' }}
          // Text alternative for the video (WCAG 1.2): what it shows, for VoiceOver users. Skip is always on screen.
          accessible accessibilityRole="image"
          accessibilityLabel={'Intro video, about one minute, no speech. A crew reaches a crash and gets everyone out of the rig. The captain photographs the car with the iPad, FULLCHARGE identifies it and shows where to cut, and the scene is shared with the zone. A second engine opens it on the way in. Both crews free the driver just before the battery catches fire, then put the fire out. Use Skip to continue.'}
          onMessage={(e) => { const m = e.nativeEvent.data; if (m === 'ended' || m === 'error') finish(); if (m === 'muted') setMuted(true); }}
          onError={finish} />
      )}
      <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Skip the intro video" hitSlop={12}
        style={({ pressed }) => ({ position: 'absolute', top: insets.top + 12, right: 16, minHeight: 48, paddingHorizontal: 20, borderRadius: 24,
          justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,255,255,.3)' : 'rgba(0,0,0,.55)', borderWidth: 2, borderColor: 'rgba(255,255,255,.6)' })}>
        <Text style={{ color: C.text, fontFamily: F.display, fontSize: 18 }}>{replay ? 'Close' : 'Skip ›'}</Text>
      </Pressable>
      {muted && <Text style={{ position: 'absolute', bottom: insets.bottom + 16, alignSelf: 'center', color: '#bbb', fontSize: 15 }}>Sound off — turn off Silent / Low Power to hear it</Text>}
    </View>
  );
}
