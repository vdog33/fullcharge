// Day / Night slider on the zone maps (beside Move fire). Sets itself from sunset / sunrise at the scene (offline);
// a tap slides it the other way by hand. Sliding it back to what the sun says returns it to Auto.
// The setting lives in the shared scene state, so the zone map, command view and Hazmat map always agree.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, Text, View } from 'react-native';
import { Icon } from './Icon';
import { flipNight, isNightAt } from '../lib/sun-core';
import { getScene, setScene, subscribeScene } from '../lib/scene';
import { C, F, TARGET } from '../theme';

type At = { lat: number; lng: number } | null | undefined;

/** Day/night for the scene at `at`: follows the sun unless the crew set it by hand. */
export function useDayNight(at: At) {
  const [, rerender] = useState(0);
  useEffect(() => subscribeScene(() => rerender((n) => n + 1)), []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const autoNight = at ? isNightAt(at.lat, at.lng, new Date(now)) : null;
  const sc = getScene();
  useEffect(() => {
    if (autoNight !== null && sc.nightSource === 'auto' && sc.night !== autoNight) setScene({ night: autoNight });
  }, [autoNight, sc.nightSource, sc.night]);
  const night = sc.nightSource === 'auto' && autoNight !== null ? autoNight : sc.night;
  const flip = (want: boolean) => setScene(flipNight(want, autoNight));
  return { night, auto: sc.nightSource === 'auto' && autoNight !== null, flip };
}

const SEG_W = 84;

/** The slider itself. `night`/`auto`/`onFlip` come from useDayNight. */
export function DayNightSwitch({ night, auto, onFlip }: { night: boolean; auto: boolean; onFlip: (night: boolean) => void }) {
  const x = useRef(new Animated.Value(night ? SEG_W : 0)).current;
  const [rm, setRm] = useState(false);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setRm).catch(() => {}); }, []);
  useEffect(() => {
    if (rm) { x.setValue(night ? SEG_W : 0); return; }
    Animated.timing(x, { toValue: night ? SEG_W : 0, duration: 160, useNativeDriver: true }).start();
  }, [night, rm]);
  const label = `${night ? 'Night' : 'Day'} plume${auto ? ', set automatically from sunset' : ', set by hand'}`;
  return (
    <Pressable onPress={() => onFlip(!night)} accessibilityRole="switch" accessibilityState={{ checked: night }}
      accessibilityLabel={label} accessibilityHint={`Double tap for the ${night ? 'day' : 'night'} plume`}
      style={{ borderRadius: 10, borderWidth: 2, borderColor: 'rgba(255,255,255,0.75)', backgroundColor: 'rgba(0,0,0,0.8)', padding: 2 }}>
      <View style={{ flexDirection: 'row', width: SEG_W * 2, height: TARGET.min - 8 }}>
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: SEG_W, borderRadius: 7, backgroundColor: '#FFF', transform: [{ translateX: x }] }} />
        <Seg icon="sun" text="Day" on={!night} />
        <Seg icon="moon" text="Night" on={night} />
      </View>
      <Text style={{ color: auto ? C.green : C.hazmat, fontWeight: '700', fontSize: 15, textAlign: 'center', paddingTop: 1 }}>
        {auto ? 'AUTO' : 'SET BY HAND'}
      </Text>
    </Pressable>
  );
}

const Seg = ({ icon, text, on }: { icon: 'sun' | 'moon'; text: string; on: boolean }) => (
  <View style={{ width: SEG_W, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
    <Icon name={icon} size={18} color={on ? C.hazmatText : '#FFF'} />
    <Text style={{ color: on ? C.hazmatText : '#FFF', fontFamily: F.display, fontSize: 17 }}>{text}</Text>
  </View>
);
