// Preplans list: my department's preplans and those of every department in my zones. Saved on the device for no-signal use.
// Department chiefs (department admins) add new ones here. Primary action: Add a preplan (chiefs only; everyone else just opens one).
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Btn, Chips, Empty, H1, Input, Muted, Notice, Row, Screen } from '../../src/components/ui';
import { myPreplanOwners, Owner, refreshPreplans } from '../../src/lib/preplans';
import { byDistance, distLabel, kindLabel, matchPreplan, ownerName, Preplan } from '../../src/lib/preplans-core';
import { lastFix, quickFix } from '../../src/lib/here';
import type { LatLng } from '../../src/lib/geo';
import { S } from '../../src/theme';

export default function PreplanList() {
  const r = useRouter();
  // pick=1 (Start new / BESS): approved preplans, closest first; tapping one starts the scene on it. kind=bess filters.
  const { drafts, pick: pickParam, kind } = useLocalSearchParams<{ drafts?: string; pick?: string; kind?: string }>();
  const picking = pickParam === '1';
  const [here, setHere] = useState<LatLng | null>(lastFix());
  const [onlyDrafts, setOnlyDrafts] = useState(drafts === '1');
  const [list, setList] = useState<Preplan[]>([]);
  const [offline, setOffline] = useState(false);
  const [q, setQ] = useState('');
  const [owners, setOwners] = useState<Owner[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useFocusEffect(useCallback(() => {
    refreshPreplans().then((x) => { setList(x.list); setOffline(x.offline); });
    myPreplanOwners().then(setOwners).catch((e) => setErr((e as Error).message));
    if (picking) quickFix().then((f) => { if (f && f !== 'denied') setHere(f); }).catch(() => {});
  }, []));

  const filtered = list.filter((p) => matchPreplan(p, q) && (!onlyDrafts || p.status === 'draft')
    && (!picking || p.status === 'approved') && (!kind || p.kind === kind || (kind === 'bess' && p.kind === 'charging')));
  const shown = picking ? byDistance(filtered, here) : filtered.map((p) => ({ ...p, distM: null as number | null }));
  const key = (o: Owner) => `${o.kind}:${o.id}`;
  const add = (k: string) => r.push(`/preplan/edit?owner=${encodeURIComponent(k)}`);

  return (
    <Screen>
      <H1>{picking ? (kind === 'bess' ? 'Preplanned battery sites' : 'Pick a preplanned site') : 'Preplans'}</H1>
      <Muted>Target hazards, charging sites and battery storage your chiefs have mapped — shut-offs, contacts, notes.</Muted>
      {offline && <Notice tone="info" title="No signal">Showing the preplans saved on this device.</Notice>}
      {!!err && <Notice tone="danger">{err}</Notice>}

      {!picking && owners.length > 0 && (owners.length === 1
        ? <Btn big tone="red" icon="plus" label="Add a preplan" sub={owners[0].name} onPress={() => add(key(owners[0]))} />
        : <View style={{ gap: S.sm }}>
            <Chips label="Whose preplan?" options={owners.map((o) => ({ key: key(o), label: o.name }))} value={pick ?? undefined} onChange={setPick} />
            <Btn big tone="red" icon="plus" label="Add a preplan" disabled={!pick} reason="Pick the department first." onPress={() => pick && add(pick)} />
          </View>)}

      {!picking && list.some((p) => p.status === 'draft') && (
        <Chips label="Show" options={[{ key: 'all', label: 'All' }, { key: 'drafts', label: 'Waiting for approval' }]} value={onlyDrafts ? 'drafts' : 'all'} onChange={(k) => setOnlyDrafts(k === 'drafts')} />
      )}
      <Input label="Find a preplan" icon="search" placeholder="Name or street" value={q} onChangeText={setQ} autoCorrect={false} />
      {shown.length ? shown.map((p) => (
        <Row key={p.id} title={p.name} meta={[p.distM != null ? distLabel(p.distM) : '', kindLabel(p.kind), p.address, ownerName(p)].filter(Boolean).join(' · ')}
          pill={p.status === 'draft' ? 'Draft' : undefined}
          onPress={() => r.push(picking ? `/command?preplan=${p.id}` : `/preplan/${p.id}`)} />
      )) : (
        <Empty icon="doc" title={q ? 'No match' : 'No preplans yet'}
          body={q ? 'Try part of the name or the street.' : owners.length ? 'Add the first one — e.g. a substation, a charging lot or a battery yard.' : 'Your department chiefs add preplans. Yours and those of the departments in your zones show here and on the map.'} />
      )}
    </Screen>
  );
}
