// Admin — chiefs only (zone admins). Everything that isn't needed on scene: preplans to approve, adding preplans,
// zone members and admin rights, the invite code. The same tools on a computer: the web admin (link at the bottom).
// Primary action: Approve the waiting preplans (when there are any), otherwise Add a preplan.
import React, { useCallback, useState } from 'react';
import { Alert, Linking, Share, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Btn, Card, Chips, Empty, H1, H2, Input, LinkRow, Muted, Notice, Pill, Row, Screen, st } from '../../src/components/ui';
import { useAuth } from '../../src/lib/auth';
import { ADMIN_WEB_URL, adminZones, Member, newInvite, removeMember, renameZone, setAdmin, zoneMembers } from '../../src/lib/admin';
import { refreshPreplans } from '../../src/lib/preplans';
import { Preplan } from '../../src/lib/preplans-core';
import { OPEN_ZONE_ID, ZoneGroup } from '../../src/lib/zone-share';
import { C, F, S } from '../../src/theme';

export default function Admin() {
  const r = useRouter();
  const { user } = useAuth();
  const [zones, setZones] = useState<(ZoneGroup & { unit: string })[] | null>(null);
  const [zid, setZid] = useState<string | null>(null);
  const [preplans, setPreplans] = useState<Preplan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async (pick?: string | null) => {
    try {
      const z = await adminZones();
      setZones(z);
      const id = pick ?? zid ?? z[0]?.id ?? null;
      setZid(id);
      setPreplans((await refreshPreplans()).list);
      const cur = z.find((x) => x.id === id);
      setCode(cur?.invite_code ?? ''); setName(cur?.name ?? '');
      setMembers(id && id !== OPEN_ZONE_ID ? await zoneMembers(id).catch(() => []) : []);
      setErr('');
    } catch (e) { setErr((e as Error).message); }
  }, [zid, user?.id]);
  useFocusEffect(useCallback(() => { load(); }, [user?.id]));

  const webLink = <LinkRow icon="ext" external title="Admin on a computer" sub={ADMIN_WEB_URL.replace('https://', '')} onPress={() => Linking.openURL(ADMIN_WEB_URL)} />;

  if (!user && !zones?.some((z) => z.id === OPEN_ZONE_ID)) return (
    <Screen>
      <H1>Admin</H1>
      <Notice tone="info" title="Chiefs only">Admin is for zone chiefs. Sign in with your department email first.</Notice>
      <Btn big tone="red" label="Sign in — Settings" onPress={() => r.push('/settings')} />
    </Screen>
  );
  if (zones && !zones.length) return (
    <Screen>
      <H1>Admin</H1>
      <Empty icon="users" title="You're not an admin of a zone" body="A zone's chief can make you an admin from their Admin page. Or start a zone in Menu → Zone sharing — you become its admin." />
      <Btn tone="outline" icon="users" label="Zone sharing" onPress={() => r.push('/zone')} />
    </Screen>
  );

  const zp = preplans.filter((p) => p.group_id === zid);
  const drafts = zp.filter((p) => p.status === 'draft');
  const admins = members.filter((m) => m.is_admin).length;

  function confirm(title: string, body: string, yes: string, run: () => Promise<unknown>) {
    Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: yes, style: 'destructive', onPress: () => run().then(() => load()).catch((e) => setErr((e as Error).message)) }]);
  }

  return (
    <Screen>
      <H1>Admin</H1>
      {!!err && <Notice tone="danger">{err}</Notice>}
      {zones && zones.length > 1 && <Chips label="Zone" options={zones.map((z) => ({ key: z.id, label: z.name }))} value={zid ?? undefined} onChange={(k) => load(k)} />}

      <H2 icon="doc" sub="Chief-approved preplans show on the map and in command view for the whole zone.">Preplans</H2>
      {drafts.length > 0 && (
        <Btn big tone="red" icon="check" label={`Review ${drafts.length} waiting for approval`} sub={drafts.map((d) => d.name).slice(0, 3).join(' · ')}
          onPress={() => r.push(drafts.length === 1 ? `/preplan/${drafts[0].id}` : '/preplan?drafts=1')} />
      )}
      <Btn big={!drafts.length} tone={drafts.length ? 'hazmat' : 'red'} icon="plus" label="Add a preplan" sub="Walk the site with this iPad / phone, or tap the map"
        onPress={() => zid && r.push(`/preplan/edit?group=${zid}`)} />
      <Row title={`All preplans (${zp.length})`} meta={`${zp.length - drafts.length} approved · ${drafts.length} draft`} onPress={() => r.push('/preplan')} />

      {zid !== OPEN_ZONE_ID && (<>
        <H2 icon="users" sub="Share the code with the other departments' chiefs and crews in your zone.">Invite code</H2>
        <Card>
          <Text style={{ color: C.text, fontFamily: F.black, fontSize: 40, letterSpacing: 6 }} selectable>{code || '—'}</Text>
          <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
            <View style={{ flexGrow: 1, flexBasis: 150 }}><Btn tone="outline" icon="share" label="Send code" onPress={() => Share.share({ message: `Join our FULLCHARGE zone "${name}": Menu → Zone sharing → Join, code ${code}` })} /></View>
            <View style={{ flexGrow: 1, flexBasis: 150 }}><Btn tone="danger" icon="x" label="New code" sub="Old code stops working"
              onPress={() => confirm('Make a new code?', 'The old code stops working. People already in the zone stay in.', 'New code', async () => setCode(await newInvite(zid!)))} /></View>
          </View>
        </Card>

        <H2 icon="users" sub="Admins can add and approve preplans and manage this list.">Members {members.length}</H2>
        {members.map((m) => (
          <Card key={m.user_id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={[st.body, { fontWeight: '700', flexShrink: 1 }]}>{m.unit || 'Unit not set'}</Text>
              {m.is_admin && <Pill tone="ok" label="Admin" icon="check" />}
              {m.user_id === user?.id && <Pill label="You" />}
            </View>
            <Muted>{m.email} · joined {new Date(m.joined_at).toLocaleDateString()}</Muted>
            <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
              <View style={{ flexGrow: 1, flexBasis: 150 }}>
                <Btn size="sm" tone="outline" icon="users" label={m.is_admin ? 'Remove admin' : 'Make admin'}
                  disabled={m.is_admin && admins <= 1} reason="A zone needs at least one admin."
                  onPress={() => setAdmin(zid!, m.user_id, !m.is_admin).then(() => load()).catch((e) => setErr((e as Error).message))} />
              </View>
              {m.user_id !== user?.id && (
                <View style={{ flexGrow: 1, flexBasis: 150 }}>
                  <Btn size="sm" tone="danger" icon="x" label="Remove from zone"
                    onPress={() => confirm('Remove from the zone?', `${m.unit || m.email} stops seeing this zone's scenes and preplans.`, 'Remove', () => removeMember(zid!, m.user_id))} />
                </View>
              )}
            </View>
          </Card>
        ))}

        <H2 icon="gear">Zone name</H2>
        <Input label="Name" value={name} onChangeText={setName} />
        <Btn tone="outline" label="Save name" disabled={name.trim().length < 2} reason="At least 2 letters."
          onPress={() => renameZone(zid!, name).then(() => load()).catch((e) => setErr((e as Error).message))} />
      </>)}

      <H2 icon="ext" sub="Same sign-in. Easier for long notes and for uploading PDFs.">On a computer</H2>
      {webLink}
    </Screen>
  );
}
