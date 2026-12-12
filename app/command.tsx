// Command view — the command-zone screen. iPad landscape: live map on the left (fire, zones, wind plume),
// the cut sheet or the right ERG guide on the right, scenes along the top. Moving the fire or changing the wind on a shared
// scene updates every phone viewing it. On a phone the same parts stack with a switch.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Modal, PanResponder, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Chips, Input, Muted, Seg, st } from '../src/components/ui';
import { Icon } from '../src/components/Icon';
import { ZoneMap, ZoneMapHandle } from '../src/components/ZoneMap';
import { DayNightSwitch, useDayNight } from '../src/components/DayNightSwitch';
import { SheetItems } from '../src/components/SheetItems';
import { SheetZoom } from '../src/components/SheetZoom';
import { getWeather, Weather } from '../src/lib/weather';
import { Checkin, checkIn, CheckStatus, deviceId, listCheckins, watchCheckins } from '../src/lib/checkins';
import { ShareToZoneBtn } from '../src/components/ShareToZoneBtn';
import { HazmatTeam, HazmatRequest, hazmatTeams, requestHazmat, requestsFor } from '../src/lib/hazmat-request';
import { PreplanMarks } from '../src/components/PreplanMarks';
import { PreplanPanel } from '../src/components/PreplanPanel';
import { SpotPhoto } from '../src/components/SpotPhoto';
import { ensureAllFor } from '../src/lib/preplan-media';
import { cachedPreplans, getPreplan, refreshPreplans } from '../src/lib/preplans';
import { closeUp, markLevel, nearbyPreplans, Preplan, preplanIdFromRef, preplanRef, Spot } from '../src/lib/preplans-core';
import { useFacing } from '../src/lib/facing';
import { DotErgInline } from '../src/components/DotErgInline';
import { ergFor } from '../src/lib/chem-guide';
import { ZONES } from '../src/data/catalog';
import { getRecents } from '../src/lib/history';
import { recentName } from '../src/lib/recent-nav';
import { getGuide, guideIndex, loadPacks } from '../src/lib/packs';
import { Guide } from '../src/lib/match-core';
import { lastFix, quickFix } from '../src/lib/here';
import { getScene } from '../src/lib/scene';
import { COMPASS, Compass, compassDeg, distanceM, LatLng, toCompass } from '../src/lib/geo';
import { useAuth } from '../src/lib/auth';
import { supabase } from '../src/lib/supabase';
import { ago, endIncident, getMyUnit, isMine, setMyUnit, Incident, liveIncidents, myGroups, OPEN_ZONE, OPEN_ZONE_ID, updateIncident, watchIncidents } from '../src/lib/zone-share';
import { C, F, R, S } from '../src/theme';

type Pane = 'Preplan' | 'Cut sheet' | 'ERG' | 'Map';
type Focus = { label: string; guides: Guide[]; at: LatLng | null; windFrom: number | null; ref?: string; incident?: Incident; preplan?: Preplan };

function guidesForRef(ref: string | null | undefined): Guide[] {
  if (!ref) return [];
  if (ref.startsWith('vehicle:')) return guideIndex().filter((g) => g.vehicleId === ref.slice(8));
  const keys = ref.startsWith('guide:') ? ref.slice(6) : ref;
  return keys.split(',').map(getGuide).filter((g): g is Guide => !!g);
}
const fromIncident = (i: Incident): Focus => ({
  label: [i.unit, i.vehicle].filter(Boolean).join(' · '), guides: guidesForRef(i.vehicle_ref), ref: i.vehicle_ref ?? undefined,
  at: i.lat != null && i.lng != null ? { lat: i.lat, lng: i.lng } : null, windFrom: i.wind_from_deg, incident: i,
});

// How many command screens are open per incident (finding the vehicle stacks a second one on top).
// Only leaving the last one ends the incident.
const openCount = new Map<string, number>();

export default function Command() {
  const r = useRouter();
  const { incident: incidentId, preplan: preplanId } = useLocalSearchParams<{ incident?: string; preplan?: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // Side-by-side only when there's real height too (an iPhone Pro Max sideways is wide but short → stacked layout).
  const wide = width >= 700 && width > height && height >= 500;
  const [pane, setPane] = useState<Pane>(preplanId ? 'Preplan' : wide ? 'Cut sheet' : 'Map');
  const [paneH, setPaneH] = useState(0);
  const [rightH, setRightH] = useState(0);
  const [wx, setWx] = useState<Weather | null>(null);
  const [windOpen, setWindOpen] = useState(false);
  // Where the wind came from: weather (default), marked by facing it, picked by hand, or set by the sharing unit.
  const [windSrc, setWindSrc] = useState<'weather' | 'marked' | 'manual' | 'shared' | null>(null);
  const { facing, mark } = useFacing(windOpen); // compass runs only while the wind panel is open
  const [markMsg, setMarkMsg] = useState('');
  const [bodyH, setBodyH] = useState(0); // phone: room left for the map / sheet under the tabs
  const [resetN, setResetN] = useState(0); // bumps on divider double-tap → cut sheet fits again
  // Draggable middle: how much of the width the map gets (0.25–0.75). Remembered on this device.
  const [split, setSplit] = useState(0.5);
  const rowW = useRef(1);
  const splitNow = useRef(0.5);
  splitNow.current = split; // the drag handler is made once, so it reads the current split from here
  useEffect(() => { AsyncStorage.getItem('fullcharge.commandSplit').then((v) => { const n = Number(v); if (n >= 0.25 && n <= 0.75) setSplit(n); }).catch(() => {}); }, []);
  const clampSplit = (x: number) => Math.min(0.75, Math.max(0.25, x));
  const saveSplit = (x: number) => { setSplit(x); AsyncStorage.setItem('fullcharge.commandSplit', String(x)).catch(() => {}); };
  // Panes resize live as you drag. The cut sheet holds its size while dragging (so a zoomed sheet doesn't jump)
  // and fits the new width when you let go.
  const [dragging, setDragging] = useState(false);
  const splitAtStart = useRef(0.5);
  const dragSplit = (dx: number, phase: 'start' | 'move' | 'end') => {
    if (phase === 'start') { splitAtStart.current = splitNow.current; setDragging(true); return; }
    const x = clampSplit(splitAtStart.current + dx / Math.max(1, rowW.current));
    if (phase === 'move') setSplit(x); else { setDragging(false); saveSplit(x); }
  };
  const [checks, setChecks] = useState<Checkin[]>([]);
  const [me, setMe] = useState<string>('');
  const [myUnit, setUnitState] = useState('');
  const [showWho, setShowWho] = useState(false);
  useEffect(() => { deviceId().then(setMe); getMyUnit().then(setUnitState); }, []);
  const [err, setErr] = useState('');
  const [, tick] = useState(0);
  const [focus, setFocus] = useState<Focus>({ label: 'Your location', guides: [], at: lastFix(), windFrom: null });
  const live = focus.incident;
  // Open beta zone: anyone can update. Invite-only zones: the unit that shared it.
  const canEdit = !!live && live.status === 'active' && (live.group_id === OPEN_ZONE_ID || (!!user && user.id === live.created_by));

  const [openedAt] = useState(Date.now());
  const [mineInc, setMineInc] = useState(false); // this unit started it
  useEffect(() => { if (live?.id) isMine(live.id).then(setMineInc); }, [live?.id]);
  const runningMine = mineInc && live?.status === 'active';
  const [sureEnd, setSureEnd] = useState(false);
  const [placing, setPlacing] = useState(false);
  const mapRef = useRef<ZoneMapHandle>(null);
  const nav = useNavigation();
  const ending = useRef(false);
  async function doEnd() {
    if (!live) return;
    try { ending.current = true; await endIncident(live.id); r.replace('/'); } catch (e) { ending.current = false; setErr((e as Error).message); }
  }
  useEffect(() => {
    if (!live?.id) return;
    const id = live.id;
    openCount.set(id, (openCount.get(id) ?? 0) + 1);
    return () => { openCount.set(id, Math.max(0, (openCount.get(id) ?? 1) - 1)); };
  }, [live?.id]);
  // Only ever ONE Command screen. Share to zone (from inside Command), a notification or the incident list used to
  // push a second copy on top; Back then landed on the old copy and looked like it did nothing.
  useEffect(() => {
    type St = { routes: { key: string; name: string }[]; index: number };
    const st = nav.getState() as St | undefined;
    const me = st?.routes?.[st.index];
    if (!st || !me || !st.routes.some((rt) => rt.name === me.name && rt.key !== me.key)) return;
    nav.dispatch(((state: St) => {
      const routes = state.routes.filter((rt) => rt.name !== me.name || rt.key === me.key);
      return { type: 'RESET', payload: { ...state, routes, index: routes.length - 1 } };
    }) as never);
  }, []);
  // Backing out of your own running incident ends it — say so first.
  useEffect(() => {
    if (!runningMine) return;
    return nav.addListener('beforeRemove', (e: { preventDefault: () => void; data: { action: unknown } }) => {
      if (ending.current || (openCount.get(live!.id) ?? 0) > 1) return;
      e.preventDefault();
      Alert.alert('End this incident?', 'Leaving ends your incident for everyone in the zone.', [
        { text: 'Stay', style: 'cancel' },
        { text: 'End incident', style: 'destructive', onPress: async () => {
          try { ending.current = true; await endIncident(live!.id); nav.dispatch(e.data.action as never); } catch (x) { ending.current = false; setErr((x as Error).message); }
        } },
      ]);
    });
  }, [runningMine, live?.id]);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []); // scene clock

  // Opened for a shared scene (from Share to zone, a notification or the zone list).
  useEffect(() => {
    if (!incidentId || !supabase) return;
    loadPacks().then(() => supabase!.from('zone_incidents').select('*').eq('id', incidentId).single())
      .then(({ data, error }: { data: Incident | null; error: { message: string } | null }) => { if (error) setErr(error.message); else if (data) setFocus(fromIncident(data)); });
  }, [incidentId]);

  // Opened from a preplan (Preplans → Open in command): the site is the scene, the preplan takes the cut sheet's place.
  useEffect(() => {
    if (!preplanId || incidentId) return;
    getPreplan(preplanId).then((p) => { if (p) setFocus((f) => (f.incident ? f : { ...f, label: p.name, at: { lat: p.lat, lng: p.lng }, guides: [], ref: preplanRef(p.id), preplan: p })); });
  }, [preplanId]);

  // Preplans near the scene: drawn on the map, and offered when the fire is at (or next to) a preplanned site.
  const [preplans, setPreplans] = useState<Preplan[]>([]);
  useEffect(() => { cachedPreplans().then(setPreplans); refreshPreplans().then((x) => setPreplans(x.list)).catch(() => {}); }, []);
  // A shared scene that points at a preplan: everyone in the zone opens the same preplan.
  const refPreplan = preplanIdFromRef(focus.ref);
  const [photo, setPhoto] = useState<Spot | null>(null);
  const [latDelta, setLatDelta] = useState(0.005); // map zoom → how much of each preplan to draw
  const [focusSpot, setFocusSpot] = useState<string | null>(null); // the shut-off picked in the list keeps its map tag
  // The preplan on my scene: pull all its photos and PDFs now, while there's still signal.
  useEffect(() => { if (focus.preplan) ensureAllFor(focus.preplan).catch(() => {}); }, [focus.preplan?.id, focus.preplan?.updated_at]);
  useEffect(() => {
    if (!refPreplan || focus.preplan?.id === refPreplan) return;
    getPreplan(refPreplan).then((p) => { if (p) { setFocus((f) => ({ ...f, preplan: p })); setPane((x) => (x === 'Map' ? x : 'Preplan')); } });
  }, [refPreplan]);

  // Otherwise start on your own scene: your spot + the last vehicle you opened + the wind set on Isolation zones.
  useFocusEffect(useCallback(() => {
    if (incidentId || preplanId) return;
    loadPacks().then(getRecents).then((l) => {
      const x = l.find((y) => y.kind !== 'bess');
      const sc = getScene();
      setFocus((f) => (f.incident ? f : {
        label: x ? recentName(x) ?? 'Last vehicle' : 'No vehicle yet', at: f.at ?? lastFix(),
        guides: x ? guidesForRef(x.kind === 'vehicle' ? `vehicle:${x.id}` : x.id) : [],
        ref: x ? (x.kind === 'vehicle' ? `vehicle:${x.id}` : `guide:${x.id}`) : undefined,
        windFrom: sc.windSource === 'none' ? null : sc.windDeg ?? compassDeg(sc.windFrom),
      }));
    });
    quickFix().then((p) => { if (p && p !== 'denied') setFocus((f) => (f.incident || f.at ? f : { ...f, at: p })); });
  }, [incidentId]));

  // Live: someone moved the fire, changed the wind, added the vehicle or ended it → my screen follows.
  useEffect(() => (user || OPEN_ZONE ? watchIncidents((i) => setFocus((f) => {
    if (f.incident?.id !== i.id) return f;
    const n = fromIncident(i);
    return { ...n, guides: n.guides.length ? n.guides : f.guides, preplan: preplanIdFromRef(n.ref) === f.preplan?.id ? f.preplan : undefined };
  })) : undefined), [user?.id]);

  // Weather at the fire: shown on the tiles, and fills the wind by standard when nobody has set it.
  useEffect(() => {
    const at = focus.at;
    if (!at) return;
    getWeather(at).then((w) => {
      if (!w) return;
      setWx(w);
      if (w.windFromDeg == null) return;
      setFocus((f) => {
        if (f.windFrom != null) return f;
        const inc = f.incident;
        if (inc && !(inc.group_id === OPEN_ZONE_ID || user?.id === inc.created_by)) return f; // view only: shown from wx below
        if (inc) updateIncident(inc.id, { wind_from_deg: w.windFromDeg! }).catch(() => {});
        setWindSrc('weather');
        return { ...f, windFrom: w.windFromDeg };
      });
    });
  }, [focus.at ? Math.round(focus.at.lat * 100) : null, focus.at ? Math.round(focus.at.lng * 100) : null, live?.id]);
  // What the tiles and plume use: the scene's wind, else the weather's (view-only screens too).
  const windDeg = focus.windFrom ?? wx?.windFromDeg ?? null;
  const windFromWx = focus.windFrom == null && windDeg != null;
  // Day / night plume from sunset at the scene; everyone viewing works it out the same way.
  const dn = useDayNight(focus.at);

  // Hazmat: requested teams on this shared scene, and the picker to request one.
  const [hzReqs, setHzReqs] = useState<HazmatRequest[]>([]);
  const [hzPick, setHzPick] = useState<HazmatTeam[] | null>(null);
  useEffect(() => {
    if (!live?.id) { setHzReqs([]); return; }
    const load = () => requestsFor(live.id).then(setHzReqs).catch(() => {});
    load(); const t = setInterval(load, 30000); return () => clearInterval(t);
  }, [live?.id]);
  async function openHazmat() {
    try { const t = await hazmatTeams(); if (!t.length) { setErr('No hazmat teams are set up in FULLCHARGE yet. A hazmat team\'s chief turns it on in Admin.'); return; } setHzPick(t); }
    catch (e) { setErr((e as Error).message); }
  }
  function pickHazmat(t: HazmatTeam) {
    Alert.alert(`Send this scene to ${t.name}?`, 'They get an alert and can open this scene — map, zone, wind, cut sheet — until it ends. This does not dispatch them: still request hazmat through dispatch.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send', onPress: async () => { try { await requestHazmat(live!.id, t.id); setHzPick(null); setHzReqs(await requestsFor(live!.id)); } catch (e) { setErr((e as Error).message); } } },
    ]);
  }

  // Who's on this scene — live.
  useEffect(() => {
    if (!live?.id) { setChecks([]); return; }
    const load = () => listCheckins(live.id).then(setChecks).catch(() => {});
    load();
    return watchCheckins(live.id, load);
  }, [live?.id]);
  const mine = checks.find((c) => c.device_id === me);
  const responding = checks.filter((c) => c.status === 'responding');
  async function choose(st: CheckStatus) {
    if (!live) return;
    if (st === 'responding' && !myUnit.trim()) return setErr('Type your unit first so the officer on scene knows who you are.');
    if (myUnit.trim()) setMyUnit(myUnit);
    try { await checkIn(live.id, st, myUnit); setChecks(await listCheckins(live.id)); setErr(''); } catch (e) { setErr((e as Error).message); }
  }

  function moveFire(p: LatLng) {
    setFocus((f) => ({ ...f, at: p }));
    if (canEdit) updateIncident(live!.id, { lat: p.lat, lng: p.lng }).catch((e) => setErr(e.message));
  }
  function setWind(deg: number, src: 'weather' | 'marked' | 'manual') {
    setWindSrc(src);
    setMarkMsg('');
    setFocus((f) => ({ ...f, windFrom: deg }));
    if (canEdit) updateIncident(live!.id, { wind_from_deg: deg }).catch((e) => setErr(e.message));
  }

  // Top bar (replaces the nav header to give the map and sheet the room): back, what, who, end.
  const goBack = () => (r.canGoBack() ? r.back() : r.replace('/'));
  const whoChips = live && mine ? (
    <>
      <Pressable onPress={() => setShowWho((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: showWho }}
        style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Text style={{ color: C.green, fontFamily: F.display, fontSize: 15 }}>APP CHECK-IN {responding.length}</Text>
        {responding.slice(0, showWho ? 99 : wide ? 6 : 3).map((c) => (
          <View key={c.device_id} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#0F2A1A', borderWidth: 1, borderColor: '#2F7A4D' }}>
            <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }}>{c.unit || 'Unit not set'}{showWho ? ` · ${ago(c.updated_at)}` : ''}</Text>
          </View>
        ))}
        {!showWho && responding.length > (wide ? 6 : 3) && <Text style={{ color: C.muted }}>+{responding.length - (wide ? 6 : 3)}</Text>}
              </Pressable>
      <Pressable onPress={() => choose(mine.status === 'responding' ? 'watching' : 'responding')} accessibilityRole="button"
        style={{ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: C.line }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>You: {mine.status === 'responding' ? 'Coming' : 'Just looking'} · change</Text>
      </Pressable>
    </>
  ) : null;
  const status = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: S.md, paddingTop: insets.top + 4, paddingBottom: 6 }}>
      <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 10, borderRadius: 22, backgroundColor: pressed ? C.surface2 : C.surface })}>
        <Icon name="back" size={20} />
        {wide && <Text style={{ color: C.text, fontWeight: '700', fontSize: 17 }}>Back</Text>}
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: live ? '#2A0B08' : C.surface }}>
        <Icon name={live ? 'users' : 'pin'} size={16} color={live ? C.redText : C.muted} />
        <Text style={{ color: live ? C.redText : C.muted, fontFamily: F.display, fontSize: 15 }}>{!live ? (wide ? 'MY SCENE — NOT SHARED' : 'NOT SHARED') : live.status === 'active' ? (wide ? 'SHARED — LIVE' : 'LIVE') : 'ENDED'}</Text>
      </View>
      <Text style={{ color: C.text, fontWeight: '700', fontSize: 17, flexShrink: 1 }} numberOfLines={1}>{focus.label}</Text>
      {live && wide && <Text style={{ color: C.muted, fontSize: 15 }}>shared {ago(live.created_at)}{live && !canEdit ? ` · ${live.status === 'active' ? 'view only' : 'ended'}` : ''}</Text>}
      {wide && whoChips}
      {live && canEdit && (
        <Pressable onPress={() => (sureEnd ? doEnd() : (setSureEnd(true), setTimeout(() => setSureEnd(false), 4000)))} accessibilityRole="button"
          style={({ pressed }) => ({ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 8,
            borderWidth: 2, borderColor: C.redText, backgroundColor: sureEnd ? C.red : pressed ? C.surface2 : 'transparent' })}>
          <Icon name="x" size={16} color={sureEnd ? '#FFF' : C.redText} />
          <Text style={{ color: sureEnd ? '#FFF' : C.redText, fontFamily: F.display, fontSize: 15 }}>{sureEnd ? 'TAP AGAIN TO END' : wide ? 'END INCIDENT' : 'END'}</Text>
        </Pressable>
      )}
    </View>
  );

  // Dashboard tiles (option 5): temp · wind from · speed · gusts · scene clock. Wind tile opens the wind panel.
  const since = live ? Date.parse(live.created_at) : openedAt;
  const secs = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const clock = `${Math.floor(secs / 3600) ? `${Math.floor(secs / 3600)}:` : ''}${String(Math.floor((secs % 3600) / 60)).padStart(Math.floor(secs / 3600) ? 2 : 1, '0')}:${String(secs % 60).padStart(2, '0')}`;
  const editWind = !live || canEdit;
  const srcTag = windDeg == null ? undefined : windFromWx || windSrc === 'weather' ? 'wx' : windSrc === 'marked' ? 'marked' : windSrc === 'manual' ? 'set' : undefined;
  const windTile = <Tile compact={!wide} label={editWind ? 'Wind from ▾' : 'Wind from'} value={windDeg != null ? toCompass(windDeg) : wx?.windMph === 0 ? 'Calm' : 'Set'} unit={srcTag}
    on={windOpen} onPress={editWind ? () => { setMarkMsg(''); setWindOpen((x) => !x); } : undefined} />;
  const gust = wx?.gustMph != null && wx.gustMph > (wx.windMph ?? 0) ? wx.gustMph : null;
  function doMark() {
    const m = mark();
    if ('err' in m) return setMarkMsg(m.err);
    setWind(m.deg, 'marked');
    setWindOpen(false);
  }
  const windPanel = windOpen ? (
    <View style={{ borderWidth: 2, borderColor: C.hazmat, borderRadius: R.card, padding: 8, gap: 8, backgroundColor: C.warnBg }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <View style={{ flexBasis: 260, flexGrow: 2 }}>
          <Btn tone="red" icon="nav" disabled={!facing} reason="No compass reading — tap a direction below."
            label={facing ? `Mark wind from ${toCompass(facing.deg)} · ${Math.round(facing.deg)}°` : 'Mark wind direction'}
            sub="Face into the wind, hold it flat, tap" onPress={doMark} />
        </View>
        {wx?.windFromDeg != null && (
          <View style={{ flexBasis: 160, flexGrow: 1 }}>
            <Btn tone="outline" label={`Use weather · ${toCompass(wx.windFromDeg)}`} sub={wx.source} onPress={() => { setWind(wx.windFromDeg!, 'weather'); setWindOpen(false); }} />
          </View>
        )}
      </View>
      {!!markMsg && <Text style={{ color: C.hazmat, fontWeight: '700', fontSize: 17 }}>{markMsg}</Text>}
      <Chips label="Wind from" square options={COMPASS.map((c) => ({ key: c, label: c }))} value={windDeg != null ? toCompass(windDeg) : undefined}
        onChange={(c) => { setWind(compassDeg(c as Compass), 'manual'); setWindOpen(false); }} />
    </View>
  ) : null;
  const tiles = wide ? (
    <View style={{ gap: 6, paddingHorizontal: S.md, paddingBottom: 6 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Tile label="Temp" value={wx?.tempF != null ? `${wx.tempF}°F` : '—'} />
        {windTile}
        <Tile label="Speed" value={wx?.windMph != null ? `${wx.windMph}` : '—'} unit="mph" />
        <Tile label="Gusts" value={gust != null ? `${gust}` : '—'} unit="mph" />
        <Tile label={live ? 'Since shared' : 'Scene clock'} value={clock} mono />
      </View>
      {windPanel}
    </View>
  ) : (
    <View style={{ gap: 6, paddingHorizontal: S.md, paddingBottom: 6 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {windTile}
        <Tile compact label="Wind" value={wx?.windMph != null ? `${wx.windMph}${gust != null ? `-${gust}` : ''}` : '—'} unit="mph" />
        <Tile compact label="Temp" value={wx?.tempF != null ? `${wx.tempF}°` : '—'} />
        <Tile compact label={live ? 'Shared' : 'Clock'} value={clock} mono />
      </View>
      {windPanel}
    </View>
  );

  // Opened a shared scene: coming, or just looking? (Shown until you pick.) Worded so nobody mistakes it for
  // dispatch / Tablet Command data — it's only who tapped in on this app.
  const ask = live && !mine ? (
    <View style={{ marginHorizontal: S.md, marginBottom: 6, borderWidth: 2, borderColor: C.hazmat, borderRadius: R.card, padding: 10, gap: 8, backgroundColor: C.warnBg }}>
      <Text style={{ color: C.text, fontFamily: F.display, fontSize: 18 }}>Coming to this scene, or just looking?</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <View style={{ flexBasis: 180, flexGrow: 1 }}><Input label="Your unit" placeholder="e.g. Vista E151" value={myUnit} onChangeText={setUnitState} /></View>
        <View style={{ flexBasis: 140, flexGrow: 1 }}><Btn tone="red" icon="nav" label="I'm coming" sub="Shows your unit here · app only" onPress={() => choose('responding')} /></View>
        <View style={{ flexBasis: 140, flexGrow: 1 }}><Btn tone="outline" icon="eye" label="Just looking" sub="Not shown" onPress={() => choose('watching')} /></View>
      </View>
    </View>
  ) : null;
  const whoRow = !wide && whoChips ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingHorizontal: S.md, paddingBottom: 6 }}>{whoChips}</View>
  ) : null;

  // Hazmat row (shared, live scenes): which hazmat teams it was sent to, and Send to hazmat. Black with a yellow icon —
  // secondary, never competing with Share to zone. Worded so it's never mistaken for dispatch.
  const hazmatBar = live && live.status === 'active' ? (
    <View style={{ marginHorizontal: S.md, marginBottom: 6, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      {hzReqs.length > 0 && (
        <Text style={{ color: C.hazmat, fontFamily: F.display, fontSize: 15, flexShrink: 1 }}>
          SENT TO HAZMAT · {hzReqs.map((h) => `${h.name} ${ago(h.created_at)}`).join(' · ')} (app only)
        </Text>
      )}
      <View style={{ marginLeft: hzReqs.length ? 'auto' : undefined }}>
        <Btn size="sm" tone="neutral" accent="yellow" icon="warn" label={hzReqs.length ? 'Send to another hazmat team' : 'Send to hazmat'} onPress={openHazmat} />
      </View>
    </View>
  ) : null;
  // iPad: ONE slim header row (back · status · vehicle · weather · check-ins · hazmat · end) so the map and the
  // cut sheet get the height. Every target 44 pt (Apple minimum), text 15 pt+. Check-in list and wind picker open below
  // only when tapped. "Not dispatch" stays on screen for check-ins and hazmat.
  const hzLabel = hzReqs.length ? `Sent to hazmat · ${hzReqs.length}` : 'Send to hazmat';
  const wideHeader = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 4, alignItems: 'center', gap: 6, paddingLeft: Math.max(S.md, insets.left), paddingRight: Math.max(S.md, insets.right), paddingTop: insets.top + 2, paddingBottom: 4 }}>
      <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back"
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: pressed ? C.surface2 : C.surface })}>
        <Icon name="back" size={20} />
      </Pressable>
      <View accessibilityLabel={!live ? 'My scene, not shared' : live.status === 'active' ? 'Shared, live' : 'Ended'}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 8, borderRadius: 8, backgroundColor: live ? '#2A0B08' : C.surface }}>
        <Icon name={live ? 'users' : 'pin'} size={16} color={live ? C.redText : C.muted} />
        <Text style={{ color: live ? C.redText : C.muted, fontFamily: F.display, fontSize: 15 }}>{!live ? 'NOT SHARED' : live.status === 'active' ? (canEdit ? 'LIVE' : 'LIVE · VIEW') : 'ENDED'}</Text>
      </View>
      <Text style={{ color: C.text, fontWeight: '700', fontSize: 17, flexShrink: 1, minWidth: 60 }} numberOfLines={1}>{focus.label}</Text>
      <View style={{ flexDirection: 'row', gap: 4, marginLeft: 'auto' }}>
        <Tile mini label={editWind ? 'Wind ▾' : 'Wind'} value={windDeg != null ? toCompass(windDeg) : wx?.windMph === 0 ? 'Calm' : 'Set'} unit={srcTag}
          on={windOpen} onPress={editWind ? () => { setMarkMsg(''); setWindOpen((x) => !x); } : undefined} />
        <Tile mini label="mph" value={wx?.windMph != null ? `${wx.windMph}${gust != null ? `–${gust}` : ''}` : '—'} />
        <Tile mini label="Temp" value={wx?.tempF != null ? `${wx.tempF}°` : '—'} />
        <Tile mini label={live ? 'Shared' : 'Clock'} value={clock} mono />
      </View>
      {live && mine && (
        <Pressable onPress={() => setShowWho((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: showWho }}
          accessibilityLabel={`App check-in ${responding.length}. Show list`}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: '#2F7A4D', backgroundColor: showWho ? '#0F2A1A' : 'transparent' }}>
          <Text style={{ color: C.green, fontFamily: F.display, fontSize: 15 }} numberOfLines={1}>CHECK-IN {responding.length}</Text>
        </Pressable>
      )}
      {live && live.status === 'active' && (
        <Pressable onPress={openHazmat} accessibilityRole="button" accessibilityLabel={`${hzLabel}. Shares this scene in the app only. Still request hazmat through dispatch`}
          style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: pressed ? C.surface2 : C.surface, borderWidth: 1, borderColor: C.line })}>
          <Icon name="warn" size={16} color={C.hazmat} />
          <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{hzLabel}</Text>
        </Pressable>
      )}
      {live && canEdit && (
        <Pressable onPress={() => (sureEnd ? doEnd() : (setSureEnd(true), setTimeout(() => setSureEnd(false), 4000)))} accessibilityRole="button"
          accessibilityLabel={sureEnd ? 'Tap again to end the incident' : 'End incident'}
          style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 8,
            borderWidth: 2, borderColor: C.redText, backgroundColor: sureEnd ? C.red : pressed ? C.surface2 : 'transparent' })}>
          <Icon name="x" size={16} color={sureEnd ? '#FFF' : C.redText} />
          <Text style={{ color: sureEnd ? '#FFF' : C.redText, fontFamily: F.display, fontSize: 15 }} numberOfLines={1}>{sureEnd ? 'TAP AGAIN' : 'END'}</Text>
        </Pressable>
      )}
    </View>
  );
  // Opened only when tapped: the full check-in list, and the wind picker.
  const wideDrop = (showWho && whoChips) || windPanel ? (
    <View style={{ gap: 6, paddingLeft: Math.max(S.md, insets.left), paddingRight: Math.max(S.md, insets.right), paddingBottom: 6 }}>
      {showWho && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>{whoChips}</View>}
      {windPanel}
    </View>
  ) : null;

  const hazmatPicker = hzPick ? (
    <Modal visible transparent animationType="fade" onRequestClose={() => setHzPick(null)} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: S.lg }}>
        <View style={{ backgroundColor: C.surface, borderRadius: R.card, padding: S.md, gap: S.sm, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
          <Text style={{ color: C.text, fontFamily: F.display, fontSize: 22 }}>Send this scene to which hazmat team?</Text>
          <Muted>They get an alert and see this scene until it ends. This is not a dispatch request: still request hazmat through dispatch.</Muted>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: S.sm }}>
            {hzPick.map((t) => {
              const done = hzReqs.some((h) => h.department_id === t.id);
              return <Btn key={t.id} tone="neutral" accent="yellow" icon="warn" label={t.name} sub={done ? `Sent ${ago(hzReqs.find((h) => h.department_id === t.id)!.created_at)} · app only` : undefined} disabled={done} reason="Already sent this scene." onPress={() => pickHazmat(t)} />;
            })}
          </ScrollView>
          <Btn tone="outline" label="Cancel" onPress={() => setHzPick(null)} />
        </View>
      </View>
    </Modal>
  ) : null;

  // Preplans: marks within 2 km of the scene on the map; a banner when the scene is at a preplanned site.
  const near = focus.at ? nearbyPreplans<Preplan>(preplans, focus.at, 300) : [];
  const offer = !focus.preplan ? near[0] : undefined;
  const onMap = focus.at ? preplans.filter((p) => p.status === 'approved' && distanceM(focus.at!, p) < 2000) : [];
  if (focus.preplan && !onMap.some((p) => p.id === focus.preplan!.id)) onMap.push(focus.preplan);
  function showPreplan(p: Preplan) {
    setFocus((f) => ({ ...f, preplan: p, ref: f.ref ?? preplanRef(p.id), label: f.guides.length ? f.label : p.name }));
    setPane((x) => (x === 'Map' && !wide ? x : 'Preplan'));
    // Shared scene with no vehicle yet: put the preplan on it so the whole zone opens the same one.
    if (live && canEdit && !live.vehicle_ref) updateIncident(live.id, { vehicle_ref: preplanRef(p.id), vehicle: p.name }).catch((e) => setErr(e.message));
  }
  const preplanBar = offer ? (
    <View style={{ marginHorizontal: S.md, marginBottom: 6, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: C.hazmat, borderRadius: R.card, padding: 8, backgroundColor: C.warnBg }}>
      <Icon name="doc" size={20} color={C.hazmat} />
      <Text style={{ color: C.text, fontFamily: F.display, fontSize: 17, flexShrink: 1 }} numberOfLines={1}>
        PREPLAN HERE · {offer.name}{offer.distM > 30 ? ` · ${Math.round(offer.distM * 3.28084)} ft` : ''}
      </Text>
      <View style={{ marginLeft: 'auto' }}><Btn tone="hazmat" size="sm" icon="doc" label="Show preplan" onPress={() => showPreplan(offer)} /></View>
    </View>
  ) : null;
  const rightOpts: Pane[] = [...(focus.preplan ? ['Preplan' as const] : []), ...(focus.guides.length || !focus.preplan ? ['Cut sheet' as const] : []), 'ERG'];
  const shown: Pane = pane === 'Map' ? (wide ? rightOpts[0] : 'Map') : rightOpts.includes(pane) ? pane : rightOpts[0];
  const preplanPane = focus.preplan ? (
    <View style={{ gap: S.block }}>
      {!live && <ShareToZoneBtn compact vehicleRef={preplanRef(focus.preplan.id)} title={focus.preplan.name} />}
      <PreplanPanel p={focus.preplan} onSpot={(lat, lng, id) => { setFocusSpot(id); if (!wide) setPane('Map'); setTimeout(() => mapRef.current?.goTo({ lat, lng }, 40), wide ? 0 : 350); }} />
    </View>
  ) : null;

  const mapH = wide ? Math.max(300, paneH || height - insets.top - insets.bottom - 180) : Math.max(240, bodyH || height * 0.5);
  const map = focus.at ? (
    <View style={{ height: mapH }}>
      <ZoneMap ref={mapRef} key={live?.id ?? 'mine'} fire={focus.at} you={lastFix()} mapType="satellite" height={mapH}
        plumeHeading={((windDeg ?? 0) + 180) % 360} plumeHalfDeg={windDeg != null ? (dn.night ? ZONES.plume_night_spread_deg : ZONES.plume_day_spread_deg) : 0}
        plumeLenM={windDeg != null ? (dn.night ? ZONES.plume_night_m : ZONES.plume_day_m) : 0} onMoveFire={moveFire} tapToPlace={placing} onZoom={setLatDelta}>
        <PreplanMarks list={onMap} detailId={focus.preplan?.id} onOpen={showPreplan} onSpot={(sp) => { setFocusSpot(sp.id); setPhoto(sp); }} level={markLevel(latDelta)}
          pxPerDegLat={latDelta > 0 ? mapH / latDelta : undefined} focusSpot={focusSpot} close={closeUp(latDelta)} />
      </ZoneMap>
      <SpotPhoto spot={photo} onClose={() => setPhoto(null)} />
      {/* Map buttons: move the fire (tap where it is) and jump back to the scene. */}
      <View style={{ position: 'absolute', left: 8, bottom: 8, right: 8, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 }} pointerEvents="box-none">
        {(!live || canEdit) && (
          <Pressable onPress={() => setPlacing((x) => !x)} accessibilityRole="button" accessibilityState={{ selected: placing }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 12, borderRadius: 8, backgroundColor: placing ? '#FFF' : 'rgba(0,0,0,0.8)', borderWidth: 2, borderColor: placing ? '#FFF' : C.hazmat }}>
            <Icon name={placing ? 'check' : 'fire'} size={18} color={placing ? C.hazmatText : C.hazmat} />
            <Text style={{ color: placing ? C.hazmatText : C.text, fontWeight: '700', fontSize: 17 }}>{placing ? 'Done' : 'Move fire'}</Text>
          </Pressable>
        )}
        <Pressable onPress={() => mapRef.current?.frame(ZONES.warm_m)} accessibilityRole="button" accessibilityLabel="Back to the scene"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 12, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.8)', borderWidth: 2, borderColor: C.line }}>
          <Icon name="target" size={18} />
          <Text style={{ color: C.text, fontWeight: '700', fontSize: 17 }}>Back to scene</Text>
        </Pressable>
        <DayNightSwitch night={dn.night} auto={dn.auto} onFlip={dn.flip} />
      </View>
      {placing && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 8, right: 8, alignItems: 'center' }}>
          <Text style={{ color: C.hazmatText, backgroundColor: C.hazmat, fontWeight: '700', fontSize: 17, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, overflow: 'hidden' }}>
            Tap the map where the fire is{live ? ' — everyone sees it' : ''}
          </Text>
        </View>
      )}
    </View>
  ) : <Muted>Waiting for your location…</Muted>;

  const openFull = () => r.push(`/guide?keys=${focus.guides.map((g) => g.key).join(',')}&title=${encodeURIComponent(focus.label)}`);
  // Full cut sheet page: a small button beside the tabs (was a big button under the sheet that got cut off).
  const fullBtn = focus.guides.length ? (
    <Pressable onPress={openFull} accessibilityRole="button" accessibilityLabel="Open the full cut sheet page"
      style={({ pressed }) => ({ minHeight: 56, minWidth: 56, paddingHorizontal: wide ? 14 : 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        borderRadius: R.card, borderWidth: 2, borderColor: C.line, backgroundColor: pressed ? C.surface2 : C.surface })}>
      <Icon name="book" size={20} />
      {wide && <Text style={{ color: C.text, fontFamily: F.display, fontSize: 15 }}>Full page</Text>}
    </Pressable>
  ) : null;
  const sheetH = wide ? Math.max(320, rightH) : Math.max(280, bodyH);
  const sheet = (
    <View style={{ gap: S.block }}>
      {!live && focus.ref && <ShareToZoneBtn compact vehicleRef={focus.ref} title={focus.label} />}
      {focus.guides.length ? <>
        <SheetZoom key={`z${resetN}`} guides={focus.guides} height={sheetH} freeze={dragging} />
        <SheetItems guides={focus.guides} />
      </> : <Btn icon="search" label="Find the vehicle" onPress={() => r.push('/search')} />}
    </View>
  );
  // ERG pane: the right DOT ERG guide for this vehicle (hydrogen 115, NiMH 171…), shown in place — no extra button.
  const ergCheck = ergFor(focus.guides.find((g) => /FCEV/i.test(g.powertrain ?? ''))?.powertrain ?? focus.guides[0]?.powertrain,
    focus.guides.find((g) => g.battery)?.battery?.chem);
  const ergLabel = `ERG ${ergCheck.guides.join('+')}`;
  const erg = <DotErgInline check={ergCheck} height={wide ? Math.max(320, rightH - 60) : Math.max(280, bodyH - 60)} />;

  // Double-tap the middle handle: half and half, map back on the fire, cut sheet fitted again.
  function recenter() {
    saveSplit(0.5);
    setResetN((n) => n + 1);
    setTimeout(() => mapRef.current?.frame(ZONES.warm_m), 350); // after the panes have resized
  }

  if (wide) return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {wideHeader}
      {wideDrop}
      {ask}
      {preplanBar}
      {hazmatPicker}
      {!!err && <Text style={{ color: C.redText, paddingHorizontal: S.md }}>{err}</Text>}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'stretch', paddingLeft: Math.max(S.md, insets.left), paddingRight: Math.max(S.md, insets.right), paddingBottom: Math.max(8, insets.bottom) }}
        onLayout={(e) => { rowW.current = e.nativeEvent.layout.width; }}>
        <View style={{ flex: split, minWidth: 0 }} onLayout={(e) => setPaneH(Math.round(e.nativeEvent.layout.height))}>{map}</View>
        <Divider onDrag={dragSplit} onReset={recenter} active={dragging} />
        <View style={{ flex: 1 - split, minWidth: 0, gap: S.sm }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View style={{ flex: 1 }}><Seg label="Right side" options={rightOpts} value={shown} onChange={setPane} render={(o) => (o === 'ERG' ? ergLabel : o)} /></View>
            {shown === 'Cut sheet' && fullBtn}
          </View>
          <View style={{ flex: 1 }} onLayout={(e) => setRightH(Math.round(e.nativeEvent.layout.height))}>
            <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: S.block }}>{shown === 'ERG' ? erg : shown === 'Preplan' ? preplanPane : sheet}</ScrollView>
          </View>
        </View>
      </View>
    </View>
  );
  // iPhone: compact bar, one row of tiles, tabs, then the map / sheet fills the rest of the screen.
  // The map is NOT inside a scroll view, so panning the map never scrolls the page.
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {status}
      {whoRow}
      {ask}
      {tiles}
      {preplanBar}
      {hazmatBar}
      {hazmatPicker}
      {!!err && <Text style={{ color: C.redText, paddingHorizontal: S.md }}>{err}</Text>}
      <View style={{ paddingHorizontal: S.md, paddingBottom: 6, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Seg label="Show" options={['Map', ...rightOpts] as Pane[]} value={shown} onChange={setPane} render={(o) => (o === 'ERG' ? ergLabel : o)} /></View>
        {shown === 'Cut sheet' && fullBtn}
      </View>
      <View style={{ flex: 1, paddingHorizontal: S.md, paddingBottom: Math.max(8, insets.bottom) }} onLayout={(e) => setBodyH(Math.round(e.nativeEvent.layout.height) - Math.max(8, insets.bottom))}>
        {shown === 'Map' ? map : (
          <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: S.block }}>{shown === 'ERG' ? erg : shown === 'Preplan' ? preplanPane : sheet}</ScrollView>
        )}
      </View>
    </View>
  );
}

/** Small weather tile: label and value on one line, so the map keeps the room. */
function Tile({ label, value, unit, on, mono, onPress, compact, mini }: { label: string; value: string; unit?: string; on?: boolean; mono?: boolean; onPress?: () => void; compact?: boolean; mini?: boolean }) {
  const fg = on ? C.hazmatText : C.text;
  // iPad header: label + value on one 44-pt line (Apple's minimum touch size), text never under 15 pt.
  if (mini) return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${label} ${value} ${unit ?? ''}`}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1.5,
        borderColor: on ? '#FFF' : onPress ? C.hazmat : C.border, backgroundColor: on ? '#FFF' : pressed ? C.surface2 : C.warnBg })}>
      <Text style={{ color: on ? C.hazmatText : C.hazmat, fontFamily: F.display, fontSize: 15 }} numberOfLines={1}>{label.toUpperCase()}</Text>
      <Text style={{ color: fg, fontFamily: F.black, fontSize: 17, fontVariant: mono ? ['tabular-nums'] : undefined }} numberOfLines={1}>
        {value}{unit && value !== '—' ? <Text style={{ fontSize: 15, fontFamily: F.display }}> {unit}</Text> : null}
      </Text>
    </Pressable>
  );
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${label} ${value} ${unit ?? ''}`}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: compact ? 60 : 100, minWidth: 0, minHeight: compact ? 52 : 48, flexDirection: compact ? 'column' : 'row', alignItems: compact ? 'flex-start' : 'center', justifyContent: 'center',
        gap: compact ? 0 : 8, paddingHorizontal: compact ? 8 : 10, borderRadius: 8, borderWidth: 1.5,
        borderColor: on ? '#FFF' : onPress ? C.hazmat : C.border, backgroundColor: on ? '#FFF' : pressed ? C.surface2 : C.warnBg })}>
      <Text style={{ color: on ? C.hazmatText : C.hazmat, fontFamily: F.display, fontSize: 15, letterSpacing: 0.4 }} numberOfLines={2}>{label.toUpperCase()}</Text>
      <Text style={{ color: fg, fontFamily: F.black, fontSize: compact ? 18 : 20, fontVariant: mono ? ['tabular-nums'] : undefined }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
        {value}{unit && value !== '—' ? <Text style={{ fontSize: 15, fontFamily: F.display }}> {unit}</Text> : null}
      </Text>
    </Pressable>
  );
}

/** The middle bar between map and cut sheet: drag left / right (panes follow live); double-tap = 50/50 + recenter both. */
function Divider({ onDrag, onReset, active }: { onDrag: (dx: number, phase: 'start' | 'move' | 'end') => void; onReset: () => void; active: boolean }) {
  const lastTap = useRef(0);
  const cb = useRef(onDrag);
  cb.current = onDrag; // the responder is made once; always call the latest handler
  const reset = useRef(onReset);
  reset.current = onReset;
  // The second tap of a double-tap is NOT a drag: before, it started a drag from the old split and saved that back
  // on release, which undid the 50/50 reset.
  const skip = useRef(false);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false, // keep the drag even if the finger crosses the map
    onPanResponderGrant: () => {
      const now = Date.now();
      if (now - lastTap.current < 400) { lastTap.current = 0; skip.current = true; reset.current(); return; }
      lastTap.current = now;
      skip.current = false;
      cb.current(0, 'start');
    },
    onPanResponderMove: (_e, g) => { if (!skip.current) cb.current(g.dx, 'move'); },
    onPanResponderRelease: (_e, g) => { if (skip.current) { skip.current = false; return; } cb.current(g.dx, 'end'); },
    onPanResponderTerminate: (_e, g) => { if (skip.current) { skip.current = false; return; } cb.current(g.dx, 'end'); },
  })).current;
  return (
    <View {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel="Divider between map and cut sheet. Drag to resize, double-tap for half and half and recenter."
      style={{ width: 32, alignItems: 'center', justifyContent: 'center', zIndex: 5 }}>
      <View style={{ width: active ? 6 : 4, flex: 1, borderRadius: 3, backgroundColor: active ? C.hazmat : C.line }} />
      <View style={{ position: 'absolute', width: 28, height: 64, borderRadius: 14, backgroundColor: active ? C.hazmat : C.surface2, borderWidth: 2, borderColor: C.text, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 12, height: 2, borderRadius: 1, backgroundColor: active ? C.hazmatText : C.text }} />)}
      </View>
    </View>
  );
}
