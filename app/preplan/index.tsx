// Preplans list: target hazards, charging sites and battery storage in my zones. Saved on the device for no-signal use.
// Chiefs (zone admins) add new ones here. Primary action: Add a preplan (chiefs only; everyone else just opens one).
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Btn, Chips, Empty, H1, Input, Muted, Notice, Row, Screen } from '../../src/components/ui';
import { canEditZone, refreshPreplans } from '../../src/lib/preplans';
import { kindLabel, matchPreplan, Preplan } from '../../src/lib/preplans-core';
import { myGroups, ZoneGroup } from '../../src/lib/zone-share';
import { S } from '../../src/theme';

export default function PreplanList() {
  const r = useRouter();
  const { drafts } = useLocalSearchParams<{ drafts?: string }>();
  const [onlyDrafts, setOnlyDrafts] = useState(drafts === '1');
  const [list, setList] = useState<Preplan[]>([]);
  const [offline, setOffline] = useState(false);
  const [q, setQ] = useState('');
  const [zones, setZones] = useState<ZoneGroup[]>([]);
  const [editable, setEditable] = useState<string[]>([]);
  const [zonePick, setZonePick] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useFocusEffect(useCallback(() => {
    refreshPreplans().then((x) => { setList(x.list); setOffline(x.offline); });
    myGroups().then(async (g) => {
      setZones(g);
      const ok = await Promise.all(g.map((z) => canEditZone(z.id).catch(() => false)));
      setEditable(g.filter((_z, i) => ok[i]).map((z) => z.id));
    }).catch((e) => setErr((e as Error).message));
  }, []));

  const shown = list.filter((p) => matchPreplan(p, q) && (!onlyDrafts || p.status === 'draft'));
  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? '';
  const add = (groupId: string) => r.push(`/preplan/edit?group=${groupId}`);

  return (
    <Screen>
      <H1>Preplans</H1>
      <Muted>Target hazards, charging sites and battery storage your chiefs have mapped — shut-offs, contacts, notes.</Muted>
      {offline && <Notice tone="info" title="No signal">Showing the preplans saved on this device.</Notice>}
      {!!err && <Notice tone="danger">{err}</Notice>}

      {editable.length > 0 && (editable.length === 1
        ? <Btn big tone="red" icon="plus" label="Add a preplan" sub={zoneName(editable[0])} onPress={() => add(editable[0])} />
        : <View style={{ gap: S.sm }}>
            <Chips label="Add to which zone?" options={editable.map((id) => ({ key: id, label: zoneName(id) }))} value={zonePick ?? undefined} onChange={setZonePick} />
            <Btn big tone="red" icon="plus" label="Add a preplan" disabled={!zonePick} reason="Pick the zone first." onPress={() => zonePick && add(zonePick)} />
          </View>)}

      {list.some((p) => p.status === 'draft') && (
        <Chips label="Show" options={[{ key: 'all', label: 'All' }, { key: 'drafts', label: 'Waiting for approval' }]} value={onlyDrafts ? 'drafts' : 'all'} onChange={(k) => setOnlyDrafts(k === 'drafts')} />
      )}
      <Input label="Find a preplan" icon="search" placeholder="Name or street" value={q} onChangeText={setQ} autoCorrect={false} />
      {shown.length ? shown.map((p) => (
        <Row key={p.id} title={p.name} meta={[kindLabel(p.kind), p.address, zoneName(p.group_id)].filter(Boolean).join(' · ')}
          pill={p.status === 'draft' ? 'Draft' : undefined} onPress={() => r.push(`/preplan/${p.id}`)} />
      )) : (
        <Empty icon="doc" title={q ? 'No match' : 'No preplans yet'}
          body={q ? 'Try part of the name or the street.' : editable.length ? 'Add the first one — e.g. a substation, a charging lot or a battery yard.' : 'Your chiefs add preplans for your zone. They show here and on the map.'} />
      )}
    </Screen>
  );
}
