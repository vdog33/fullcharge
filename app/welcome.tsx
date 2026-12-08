// First open: Welcome (animated) → Responder Acknowledgment (must agree) → Quick guide (4 swipe cards) → Scene-ready setup.
// Shown again only if the acknowledgment wording changes (TERMS_VERSION). Menu → Quick guide replays the cards.
// Animations use the built-in Animated API on the native driver, and switch off when iOS "Reduce Motion" is on.
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, Easing, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, Text, View, useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BoltShield, Btn, Wordmark } from '../src/components/ui';
import { Icon, IconName } from '../src/components/Icon';
import { acceptTerms, AGREE_LINE, TERMS, TERMS_TITLE, TERMS_VERSION } from '../src/lib/terms';
import { setSetup } from '../src/lib/setup';
import { C, F, R, S } from '../src/theme';

type Page = 'intro' | 'terms' | 'guide';
const ND = true; // native driver

function useReduceMotion() {
  const [rm, setRm] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setRm).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setRm);
    return () => sub.remove();
  }, []);
  return rm;
}

/** A value that runs `make` once on mount (or jumps to `to` with Reduce Motion). */
function useAnim(from: number, to: number, make: (v: Animated.Value) => Animated.CompositeAnimation, rm: boolean, deps: unknown[] = []) {
  const v = useRef(new Animated.Value(from)).current;
  useEffect(() => {
    if (rm) { v.setValue(to); return; }
    v.setValue(from);
    const a = make(v); a.start();
    return () => a.stop();
  }, [rm, ...deps]);
  return v;
}
const loop = (v: Animated.Value, ms: number, delay = 0) =>
  Animated.loop(Animated.sequence([Animated.delay(delay), Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.cubic), useNativeDriver: ND }),
    Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: ND })]));

export default function Welcome() {
  const { page: p0 } = useLocalSearchParams<{ page?: Page }>();
  const r = useRouter();
  const [page, setPage] = useState<Page>(p0 === 'guide' || p0 === 'terms' ? p0 : 'intro');
  const replay = p0 === 'guide'; // opened from Menu → Quick guide
  const insets = useSafeAreaInsets();
  const rm = useReduceMotion();
  // Page change: fade + slide the new page in.
  const enter = useAnim(0, 1, (v) => Animated.timing(v, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: ND }), rm, [page]);

  async function guideDone() {
    await setSetup({ guideSeenAt: Date.now() });
    if (replay) return r.canGoBack() ? r.back() : r.replace('/');
    r.replace('/setup?first=1');
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
      <Animated.View style={{ flex: 1, opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
        {page === 'intro' && <Intro rm={rm} onNext={() => setPage('terms')} />}
        {page === 'terms' && <Terms rm={rm} onAgree={async () => { await acceptTerms(); setPage('guide'); }} />}
        {page === 'guide' && <Guide rm={rm} onDone={guideDone} replay={replay} />}
      </Animated.View>
    </View>
  );
}

// ---------------- 1. Welcome ----------------
function Intro({ rm, onNext }: { rm: boolean; onNext: () => void }) {
  const { height } = useWindowDimensions();
  const pop = useAnim(0, 1, (v) => Animated.spring(v, { toValue: 1, friction: 5, tension: 60, useNativeDriver: ND }), rm);
  const ring = useAnim(0, 0.4, (v) => loop(v, 1800, 300), rm);
  const ring2 = useAnim(0, 0.8, (v) => loop(v, 1800, 1200), rm);
  const word = useAnim(0, 1, (v) => Animated.timing(v, { toValue: 1, duration: 500, delay: 350, useNativeDriver: ND }), rm);
  const tags = ['ERG', '·', 'EV', '·', 'BESS'];
  const tagV = useRef(tags.map(() => new Animated.Value(0))).current;
  const btn = useAnim(0, 1, (v) => Animated.timing(v, { toValue: 1, duration: 400, delay: 1500, useNativeDriver: ND }), rm);
  useEffect(() => {
    if (rm) { tagV.forEach((v) => v.setValue(1)); return; }
    const a = Animated.sequence([Animated.delay(800), Animated.stagger(140, tagV.map((v) => Animated.spring(v, { toValue: 1, friction: 6, useNativeDriver: ND })))]);
    a.start(); return () => a.stop();
  }, [rm]);
  const big = Math.min(180, height * 0.2);
  const ringStyle = (v: Animated.Value) => ({
    position: 'absolute' as const, width: big * 1.5, height: big * 1.5, borderRadius: big, borderWidth: 3, borderColor: C.red,
    opacity: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.8, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.6] }) }],
  });
  return (
    <View style={{ flex: 1, paddingHorizontal: S.xl, justifyContent: 'space-between' }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: S.xl }}>
        <View style={{ width: big * 2.2, height: big * 2.2, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={ringStyle(ring)} />
          <Animated.View style={ringStyle(ring2)} />
          <Animated.View style={{ opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
            <BoltShield size={big} />
          </Animated.View>
        </View>
        <Animated.View style={{ opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>
          <Wordmark fill />
        </Animated.View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }} accessible accessibilityLabel="ERG, EV, BESS">
          {tags.map((t, i) => (
            <Animated.Text key={i} style={{ color: t === '·' ? C.red : C.text, fontFamily: F.black, fontSize: 30, letterSpacing: 2,
              opacity: tagV[i], transform: [{ scale: tagV[i].interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>{t}</Animated.Text>
          ))}
        </View>
        <Animated.Text style={{ opacity: btn, color: C.muted, fontSize: 18, textAlign: 'center', maxWidth: 420 }}>
          Identify the vehicle. See where to cut and how to disable it. Works with no signal.
        </Animated.Text>
      </View>
      <Animated.View style={{ opacity: btn }}>
        <Btn big tone="red" icon="chev" label="Get started" onPress={onNext} />
      </Animated.View>
    </View>
  );
}

// ---------------- 2. Responder Acknowledgment ----------------
function Terms({ rm, onAgree }: { rm: boolean; onAgree: () => void }) {
  const [read, setRead] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const tick = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (rm) { tick.setValue(checked ? 1 : 0); return; }
    Animated.spring(tick, { toValue: checked ? 1 : 0, friction: 4, tension: 120, useNativeDriver: ND }).start();
  }, [checked, rm]);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement: l, contentOffset: o, contentSize: c } = e.nativeEvent;
    if (l.height + o.y >= c.height - 40) setRead(true);
  };
  return (
    <View style={{ flex: 1, paddingHorizontal: S.lg, gap: S.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: C.hazmat, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="warn" size={28} color={C.hazmatText} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.muted, fontFamily: F.narrowBold, fontSize: 15, letterSpacing: 1 }}>BEFORE YOU USE FULLCHARGE</Text>
          <Text style={{ color: C.text, fontFamily: F.display, fontSize: 22 }} accessibilityRole="header">{TERMS_TITLE}</Text>
        </View>
      </View>

      <View style={{ flex: 1, borderWidth: 2, borderColor: C.line, borderRadius: R.card, backgroundColor: C.surface, overflow: 'hidden' }}>
        <ScrollView onScroll={onScroll} scrollEventThrottle={64} contentContainerStyle={{ padding: S.lg, gap: S.lg }}
          onContentSizeChange={(_w, h) => { if (h < 300) setRead(true); }}>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>
            This app is a guide. It does not replace peel-and-peek, your training, or your department's policies.
          </Text>
          {TERMS.map((t) => (
            <View key={t.h} style={{ gap: 4 }}>
              <Text style={{ color: C.text, fontFamily: F.display, fontSize: 18 }}>{t.h}</Text>
              <Text style={{ color: C.muted, fontSize: 16, lineHeight: 23 }}>{t.p}</Text>
            </View>
          ))}
          <Text style={{ color: C.muted, fontSize: 15 }}>Version {TERMS_VERSION}</Text>
        </ScrollView>
      </View>
      {!read && <Text style={{ color: C.muted, fontSize: 15, textAlign: 'center' }}>Scroll to the end to continue ↓</Text>}

      <Pressable disabled={!read} onPress={() => setChecked((x) => !x)} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: !read }}
        style={({ pressed }) => ({ flexDirection: 'row', gap: 14, alignItems: 'center', padding: 14, borderRadius: R.card, borderWidth: 2,
          borderColor: checked ? '#FFF' : C.line, backgroundColor: pressed ? C.surface2 : C.surface, opacity: read ? 1 : 0.45 })}>
        <View style={{ width: 34, height: 34, borderRadius: 8, borderWidth: 3, borderColor: checked ? C.green : C.line, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ transform: [{ scale: tick }], opacity: tick }}><Icon name="check" size={24} color={C.green} /></Animated.View>
        </View>
        <Text style={{ flex: 1, color: C.text, fontSize: 16, lineHeight: 22 }}>{AGREE_LINE}</Text>
      </Pressable>

      <Btn big tone="red" icon="check" label={busy ? 'Saving…' : 'I agree'} disabled={!checked || busy}
        reason={!read ? 'Read to the end first.' : 'Tick the box above.'}
        onPress={async () => { setBusy(true); try { await onAgree(); } finally { setBusy(false); } }} />
    </View>
  );
}

// ---------------- 3. Quick guide ----------------
const CARDS: { title: string; body: string; art: (rm: boolean) => React.ReactNode }[] = [
  { title: 'START NEW', body: 'One big red button starts your incident. ACTIVE shows live scenes in your zone. PAST is what\'s done.', art: (rm) => <ArtStart rm={rm} /> },
  { title: 'Find the car — 4 ways', body: 'Camera, VIN, Voice or Manual. Camera shows its best guess and how sure it is. You confirm the car before anything else opens.', art: (rm) => <ArtFind rm={rm} /> },
  { title: 'In on-scene order', body: 'The manufacturer\'s rescue sheet first, then tabs: Disable · Cut · Fire · Water · Contacts · Battery · Tow. Pinch to zoom.', art: (rm) => <ArtTabs rm={rm} /> },
  { title: 'Share to your zone', body: 'One tap puts the car, the isolation zone and the wind on every phone in your zone — live.', art: (rm) => <ArtShare rm={rm} /> },
  { title: 'Verify. Then act.', body: 'Peel-and-peek, check the badges and labels, and follow your policies. FULLCHARGE is the guide — you make the call.', art: (rm) => <ArtVerify rm={rm} /> },
];

function Guide({ rm, onDone, replay }: { rm: boolean; onDone: () => void; replay: boolean }) {
  const { width } = useWindowDimensions();
  const [i, setI] = useState(0);
  const ref = useRef<ScrollView>(null);
  const last = i === CARDS.length - 1;
  const go = (n: number) => { ref.current?.scrollTo({ x: n * width, animated: !rm }); setI(n); };
  return (
    <View style={{ flex: 1, gap: S.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg }}>
        <Text style={{ flex: 1, color: C.muted, fontFamily: F.narrowBold, fontSize: 15, letterSpacing: 1 }}>QUICK GUIDE · {i + 1} OF {CARDS.length}</Text>
        <Pressable onPress={onDone} hitSlop={14} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
          <Text style={{ color: C.text, fontWeight: '700', fontSize: 17 }}>{replay ? 'Close' : 'Skip'}</Text>
        </Pressable>
      </View>
      <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {CARDS.map((c, n) => (
          <View key={c.title} style={{ width, paddingHorizontal: S.xl, alignItems: 'center', justifyContent: 'center', gap: S.xl }}>
            <View style={{ width: '100%', maxWidth: 440, aspectRatio: 1.3, borderRadius: 24, backgroundColor: C.surface, borderWidth: 2, borderColor: C.border,
              alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {n === i ? c.art(rm) : null /* only the visible card animates (restarts each time you land on it) */}
            </View>
            <Text style={{ color: C.text, fontFamily: F.black, fontSize: 32, textAlign: 'center' }} accessibilityRole="header">{c.title}</Text>
            <Text style={{ color: C.muted, fontSize: 19, lineHeight: 27, textAlign: 'center', maxWidth: 460 }}>{c.body}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
        {CARDS.map((c, n) => (
          <Pressable key={c.title} onPress={() => go(n)} hitSlop={8} accessibilityLabel={`Card ${n + 1}`}
            style={{ width: n === i ? 28 : 10, height: 10, borderRadius: 5, backgroundColor: n === i ? C.red : C.surface2 }} />
        ))}
      </View>
      <View style={{ paddingHorizontal: S.lg }}>
        <Btn big tone="red" icon={last ? 'check' : 'chev'} label={last ? (replay ? 'Done' : 'Set up offline') : 'Next'}
          sub={last && !replay ? 'Cut sheets, VIN decoder and your map — on this phone' : undefined}
          onPress={() => (last ? onDone() : go(i + 1))} />
      </View>
    </View>
  );
}

// ---- card art: built from the app's own icons + simple motion ----
function ArtStart({ rm }: { rm: boolean }) {
  const press = useAnim(0, 0, (v) => loop(v, 1600, 400), rm);
  const scale = press.interpolate({ inputRange: [0, 0.15, 0.3, 1], outputRange: [1, 0.93, 1, 1] });
  const ripple = press.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0, 1] });
  return (
    <View style={{ width: '78%', gap: 10 }}>
      <Animated.View style={{ transform: [{ scale }], height: 74, borderRadius: 14, backgroundColor: C.red, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, overflow: 'hidden' }}>
        <Icon name="plus" size={34} />
        <Text style={{ color: C.text, fontFamily: F.black, fontSize: 26 }}>START NEW</Text>
        <Animated.View style={{ position: 'absolute', right: 40, width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFF',
          opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.2, 3] }) }] }} />
      </Animated.View>
      {(['fire', 'clock'] as IconName[]).map((ic, k) => (
        <View key={ic} style={{ height: 52, borderRadius: 12, borderWidth: 2, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 }}>
          <Icon name={ic} size={24} /><Text style={{ color: C.text, fontFamily: F.black, fontSize: 20 }}>{k ? 'PAST' : 'ACTIVE'}</Text>
        </View>
      ))}
    </View>
  );
}

function ArtFind({ rm }: { rm: boolean }) {
  const rows: [IconName, string][] = [['cam', 'Camera'], ['id', 'VIN'], ['mic', 'Voice'], ['search', 'Manual']];
  const vs = useRef(rows.map(() => new Animated.Value(0))).current;
  const scan = useAnim(0, 0.5, (v) => loop(v, 1400, 900), rm);
  useEffect(() => {
    if (rm) { vs.forEach((v) => v.setValue(1)); return; }
    vs.forEach((v) => v.setValue(0));
    const a = Animated.stagger(120, vs.map((v) => Animated.timing(v, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(1.5)), useNativeDriver: ND })));
    a.start(); return () => a.stop();
  }, [rm]);
  return (
    <View style={{ width: '78%', gap: 8 }}>
      {rows.map(([ic, l], k) => (
        <Animated.View key={l} style={{ opacity: vs[k], transform: [{ translateX: vs[k].interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }],
          height: 50, borderRadius: 12, borderWidth: 2, borderColor: k ? C.line : C.red, backgroundColor: k ? 'transparent' : C.red,
          flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, overflow: 'hidden' }}>
          <Icon name={ic} size={24} />
          <Text style={{ color: C.text, fontFamily: F.black, fontSize: 20 }}>{l}</Text>
          {!k && <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: 4, backgroundColor: '#FFF', opacity: 0.8,
            transform: [{ translateX: scan.interpolate({ inputRange: [0, 1], outputRange: [0, 260] }) }] }} />}
        </Animated.View>
      ))}
    </View>
  );
}

function ArtTabs({ rm }: { rm: boolean }) {
  const tabs = ['Disable', 'Cut', 'Fire', 'Water', 'Contacts', 'Battery', 'Tow'];
  const [at, setAt] = useState(1);
  useEffect(() => { if (rm) return; const t = setInterval(() => setAt((x) => (x + 1) % tabs.length), 900); return () => clearInterval(t); }, [rm]);
  const icons: IconName[] = ['power', 'cut', 'fire', 'water', 'phone', 'batt', 'truck'];
  return (
    <View style={{ width: '88%', gap: 12, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {tabs.map((t, k) => (
          <View key={t} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 2, borderColor: k === at ? '#FFF' : C.line, backgroundColor: k === at ? '#FFF' : 'transparent' }}>
            <Text style={{ color: k === at ? C.hazmatText : C.text, fontWeight: '800', fontSize: 15 }}>{t}</Text>
          </View>
        ))}
      </View>
      <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons[at]} size={56} color={at === 1 ? C.hazmat : C.text} />
      </View>
    </View>
  );
}

function ArtShare({ rm }: { rm: boolean }) {
  const w1 = useAnim(0, 0.5, (v) => loop(v, 1800, 0), rm);
  const w2 = useAnim(0, 0.9, (v) => loop(v, 1800, 600), rm);
  const wave = (v: Animated.Value) => ({ position: 'absolute' as const, width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: C.hazmat,
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.4] }) }] });
  const phones = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  return (
    <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={wave(w1)} />
      <Animated.View style={wave(w2)} />
      <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: C.hazmat, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="share" size={40} color={C.hazmatText} />
      </View>
      {phones.map(([x, y], k) => (
        <View key={k} style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: x * 110 - 18, marginTop: y * 70 - 18,
          width: 36, height: 36, borderRadius: 8, borderWidth: 2, borderColor: C.line, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="truck" size={20} />
        </View>
      ))}
    </View>
  );
}

function ArtVerify({ rm }: { rm: boolean }) {
  const peel = useAnim(0, 1, (v) => Animated.loop(Animated.sequence([
    Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: ND }), Animated.delay(900),
    Animated.timing(v, { toValue: 0, duration: 500, useNativeDriver: ND }), Animated.delay(300)])), rm);
  const check = useAnim(0, 1, (v) => Animated.loop(Animated.sequence([Animated.delay(800),
    Animated.spring(v, { toValue: 1, friction: 4, useNativeDriver: ND }), Animated.delay(1000),
    Animated.timing(v, { toValue: 0, duration: 400, useNativeDriver: ND })])), rm);
  return (
    <View style={{ alignItems: 'center', gap: 16 }}>
      <View style={{ width: 200, height: 110, borderRadius: 14, backgroundColor: C.surface2, borderWidth: 2, borderColor: C.line, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="bolt" size={30} color={C.hazmat} /><Text style={{ color: C.hazmat, fontFamily: F.black, fontSize: 18 }}>HV</Text></View>
        {/* the "trim" peeling back */}
        <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 200, backgroundColor: '#3A3A3A', borderRightWidth: 3, borderColor: '#555',
          transform: [{ translateX: peel.interpolate({ inputRange: [0, 1], outputRange: [0, -150] }) }] }} />
      </View>
      <Animated.View style={{ opacity: check, transform: [{ scale: check }], flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="check" size={30} color={C.green} />
        <Text style={{ color: C.green, fontFamily: F.black, fontSize: 22 }}>VERIFIED ON SCENE</Text>
      </Animated.View>
    </View>
  );
}
