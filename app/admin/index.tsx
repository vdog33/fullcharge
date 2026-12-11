// Admin — chiefs only. Department first (it owns the preplans), then the zones you run.
//  Department: preplans waiting / add, department code (crews join with it), zones the department is in
//              (join one with the zone's invite code), members and admin rights, name.
//  Zone:       invite code, departments in the zone, people who joined directly, name.
// Same tools on a computer: the web admin (link at the bottom).
// Primary action: Review waiting preplans (when any), otherwise Add a preplan; Start a department when you have none.
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Linking, Share, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Btn, Card, Chips, Disclose, H1, H2, Input, LinkRow, Muted, Notice, Pill, Row, Screen, st } from '../../src/components/ui';
import { useAuth } from '../../src/lib/auth';
import { ADMIN_WEB_URL, adminZones, Member, newInvite, removeMember, renameZone, setAdmin, zoneMembers } from '../../src/lib/admin';
import { createDepartment, Department, DeptMember, deptJoinZone, deptLeaveZone, deptMembers, joinDepartment, myDepartments, newDeptCode,
  removeDeptMember, renameDept, setDeptAdmin, setDeptHazmat } from '../../src/lib/departments';
import { refreshPreplans } from '../../src/lib/preplans';
import { Preplan } from '../../src/lib/preplans-core';
import { supabase } from '../../src/lib/supabase';
import { OPEN_ZONE_ID, ZoneGroup } from '../../src/lib/zone-share';
import { C, F, S } from '../../src/theme';

export default function Admin() {
  const r = useRouter();
  const { user } = useAuth();
  const [depts, setDepts] = useState<Department[] | null>(null);
  const [did, setDid] = useState<string | null>(null);
  const [dMembers, setDMembers] = useState<DeptMember[]>([]);
  const [zones, setZones] = useState<(ZoneGroup & { unit: string })[]>([]);
  const [preplans, setPreplans] = useState<Preplan[]>([]);
  const [err, setErr] = useState('');
  const [newName, setNewName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [zoneCode, setZoneCode] = useState('');
  const pick = useRef<string | null>(null);

  const load = useCallback(async (choose?: string) => {
    if (choose) pick.current = choose;
    try {
      const d = await myDepartments();
      setDepts(d);
      const admin = d.filter((x) => x.is_admin);
      const id = admin.find((x) => x.id === pick.current)?.id ?? admin[0]?.id ?? null;
      pick.current = id; setDid(id);
      setDMembers(id ? await deptMembers(id).catch(() => []) : []);
      setZones((await adminZones().catch(() => [])).filter((z) => z.id !== OPEN_ZONE_ID));
      setPreplans((await refreshPreplans()).list);
      setErr('');
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [user?.id]));
  const run = (f: () => Promise<unknown>) => f().then(() => load()).catch((e) => setErr((e as Error).message));
  function confirm(title: string, body: string, yes: string, f: () => Promise<unknown>) {
    Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: yes, style: 'destructive', onPress: () => run(f) }]);
  }
  const webLink = <LinkRow icon="ext" external title="Admin on a computer" sub={ADMIN_WEB_URL.replace('https://', '')} onPress={() => Linking.openURL(ADMIN_WEB_URL)} />;

  if (!user) return (
    <Screen>
      <H1>Admin</H1>
      <Notice tone="info" title="Chiefs only">Admin is for department and zone chiefs. Sign in with your department email first.</Notice>
      <Btn big tone="red" label="Sign in — Settings" onPress={() => r.push('/settings')} />
    </Screen>
  );

  const admin = (depts ?? []).filter((d) => d.is_admin);
  const dept = admin.find((d) => d.id === did) ?? null;

  // No department I run yet: start one, or join mine.
  const noDept = depts && !admin.length ? (
    <>
      <H2 icon="users" sub="Your department owns its preplans. Your crews join it with its code; you put it in your zones.">Your department</H2>
      {depts.length > 0 && <Notice tone="info" title={`You're in ${depts.map((d) => d.name).join(', ')}`}>Ask that department's chief to make you an admin to manage it here.</Notice>}
      <Input label="Department name" placeholder="e.g. Vista Fire" value={newName} onChangeText={setNewName} />
      <Btn big tone="red" icon="plus" label="Start our department" sub="You become its admin" disabled={newName.trim().length < 2} reason="Type the department's name."
        onPress={() => run(async () => { const d = await createDepartment(newName); setNewName(''); pick.current = d.id; })} />
      <Input label="Or join yours with its code" placeholder="6-letter code" autoCapitalize="characters" value={joinCode} onChangeText={setJoinCode} maxLength={6} />
      <Btn tone="outline" label="Join department" disabled={joinCode.trim().length < 6} reason="Type the 6-letter code."
        onPress={() => run(async () => { await joinDepartment(joinCode); setJoinCode(''); })} />
    </>
  ) : null;

  const dp = dept ? preplans.filter((p) => p.department_id === dept.id) : [];
  const drafts = dp.filter((p) => p.status === 'draft');
  const dAdmins = dMembers.filter((m) => m.is_admin).length;

  const deptBlock = dept ? (
    <>
      {admin.length > 1 && <Chips label="Department" options={admin.map((d) => ({ key: d.id, label: d.name }))} value={dept.id} onChange={(k) => load(k)} />}
      <Text style={{ color: C.text, fontFamily: F.display, fontSize: 26 }}>{dept.name}</Text>

      <H2 icon="doc" sub="Your department's approved preplans download to your devices and to every zone your department is in.">Preplans</H2>
      {drafts.length > 0 && (
        <Btn big tone="red" icon="check" label={`Review ${drafts.length} waiting for approval`} sub={drafts.map((d) => d.name).slice(0, 3).join(' · ')}
          onPress={() => r.push(drafts.length === 1 ? `/preplan/${drafts[0].id}` : '/preplan?drafts=1')} />
      )}
      <Btn big={!drafts.length} tone={drafts.length ? 'hazmat' : 'red'} icon="plus" label="Add a preplan" sub="Walk the site with this iPad / phone, or tap the map"
        onPress={() => r.push(`/preplan/edit?owner=${encodeURIComponent(`department:${dept.id}`)}`)} />
      <Row title={`All preplans (${dp.length})`} meta={`${dp.length - drafts.length} approved · ${drafts.length} draft`} onPress={() => r.push('/preplan')} />

      <H2 icon="users" sub="Crews join with this code in Settings → Department — rig iPads and personal phones.">Department code</H2>
      <Card>
        <Text style={{ color: C.text, fontFamily: F.black, fontSize: 40, letterSpacing: 6 }} selectable>{dept.join_code || '—'}</Text>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          <View style={{ flexGrow: 1, flexBasis: 150 }}><Btn tone="outline" icon="share" label="Send code" onPress={() => Share.share({ message: `Join ${dept.name} in FULLCHARGE: Settings → Department → code ${dept.join_code}` })} /></View>
          <View style={{ flexGrow: 1, flexBasis: 150 }}><Btn tone="danger" icon="x" label="New code" sub="Old code stops working"
            onPress={() => confirm('Make a new code?', 'The old code stops working. People already in the department stay in.', 'New code', () => newDeptCode(dept.id))} /></View>
        </View>
      </Card>

      <H2 icon="warn" sub="Turn on if your department is a hazmat team. Officers on a shared scene can then request you; your people get an alert and see that scene until it ends.">Hazmat team</H2>
      <Card>
        <Text style={[st.body, { fontWeight: '700' }]}>{dept.is_hazmat ? 'Yes — we take hazmat requests' : 'No — not a hazmat team'}</Text>
        <Btn tone="outline" icon={dept.is_hazmat ? 'x' : 'check'} label={dept.is_hazmat ? 'Stop taking hazmat requests' : "We're a hazmat team"}
          onPress={() => confirm(dept.is_hazmat ? 'Stop taking hazmat requests?' : 'Take hazmat requests?',
            dept.is_hazmat ? 'Officers can no longer request your team on their scenes.' : `${dept.name} shows in "Request hazmat" on every shared scene in FULLCHARGE.`,
            dept.is_hazmat ? 'Stop' : 'Turn on', () => setDeptHazmat(dept.id, !dept.is_hazmat))} />
      </Card>

      <H2 icon="pin" sub="Everyone in these zones gets your approved preplans, and your people get theirs and the zone's scenes.">Zones {dept.zones.length}</H2>
      {dept.zones.map((z) => (
        <Card key={z.id}>
          <Text style={[st.body, { fontWeight: '700' }]}>{z.name}</Text>
          <Btn size="sm" tone="danger" icon="x" label="Take department out of this zone"
            onPress={() => confirm(`Leave ${z.name}?`, `Your people stop getting ${z.name}'s scenes and preplans, and the zone stops getting yours.`, 'Leave zone', () => deptLeaveZone(dept.id, z.id))} />
        </Card>
      ))}
      <Input label="Join a zone with its invite code" placeholder="6-letter code from the zone's chief" autoCapitalize="characters" maxLength={6} value={zoneCode} onChangeText={setZoneCode} />
      <Btn tone="outline" icon="plus" label="Put department in this zone" disabled={zoneCode.trim().length < 6} reason="Type the zone's 6-letter code."
        onPress={() => run(async () => { await deptJoinZone(dept.id, zoneCode); setZoneCode(''); })} />

      <Disclose title="Members" count={`${dMembers.length}`}>
        {dMembers.map((m) => (
          <Card key={m.user_id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={[st.body, { fontWeight: '700', flexShrink: 1 }]}>{m.email}</Text>
              {m.is_admin && <Pill tone="ok" label="Admin" icon="check" />}
              {m.user_id === user.id && <Pill label="You" />}
            </View>
            <Muted>Joined {new Date(m.joined_at).toLocaleDateString()}</Muted>
            <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
              <View style={{ flexGrow: 1, flexBasis: 150 }}>
                <Btn size="sm" tone="outline" icon="users" label={m.is_admin ? 'Remove admin' : 'Make admin'} disabled={m.is_admin && dAdmins <= 1}
                  reason="A department needs at least one admin." onPress={() => run(() => setDeptAdmin(dept.id, m.user_id, !m.is_admin))} />
              </View>
              {m.user_id !== user.id && (
                <View style={{ flexGrow: 1, flexBasis: 150 }}>
                  <Btn size="sm" tone="danger" icon="x" label="Remove" onPress={() => confirm('Remove from the department?', `${m.email} stops getting your department's preplans and zones.`, 'Remove', () => removeDeptMember(dept.id, m.user_id))} />
                </View>
              )}
            </View>
          </Card>
        ))}
      </Disclose>
      <DeptName dept={dept} onSave={(n) => run(() => renameDept(dept.id, n))} />
    </>
  ) : null;

  return (
    <Screen>
      <H1>Admin</H1>
      {!!err && <Notice tone="danger">{err}</Notice>}
      {depts === null ? <Muted>Loading…</Muted> : noDept ?? deptBlock}

      {zones.length > 0 && (<>
        <H2 icon="pin" sub="Zones you're an admin of.">Zone admin</H2>
        {zones.map((z) => <ZoneAdmin key={z.id} zone={z} me={user.id} onErr={setErr} />)}
      </>)}

      <H2 icon="ext" sub="Same sign-in. Easier for long notes and for uploading PDFs.">On a computer</H2>
      {webLink}
    </Screen>
  );
}

function DeptName({ dept, onSave }: { dept: Department; onSave: (n: string) => void }) {
  const [n, setN] = useState(dept.name);
  return (
    <Disclose title="Department name">
      <Input label="Name" value={n} onChangeText={setN} />
      <Btn tone="outline" label="Save name" disabled={n.trim().length < 2 || n === dept.name} reason="Change the name first." onPress={() => onSave(n)} />
    </Disclose>
  );
}

/** One zone I run: invite code, departments in it, people who joined directly, name. */
function ZoneAdmin({ zone, me, onErr }: { zone: ZoneGroup; me: string; onErr: (e: string) => void }) {
  const [code, setCode] = useState(zone.invite_code);
  const [name, setName] = useState(zone.name);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [depts, setDepts] = useState<{ id: string; name: string }[] | null>(null);
  const load = async () => {
    setMembers(await zoneMembers(zone.id).catch(() => []));
    const { data } = (await supabase?.rpc('zone_department_list', { p_zone: zone.id })) ?? { data: [] };
    setDepts((data ?? []) as { id: string; name: string }[]);
  };
  const run = (f: () => Promise<unknown>) => f().then(load).catch((e) => onErr((e as Error).message));
  const ask = (t: string, b: string, y: string, f: () => Promise<unknown>) =>
    Alert.alert(t, b, [{ text: 'Cancel', style: 'cancel' }, { text: y, style: 'destructive', onPress: () => run(f) }]);
  const admins = members?.filter((m) => m.is_admin).length ?? 0;
  return (
    <Disclose title={zone.name} count="Zone">
      <Text style={{ color: C.text, fontFamily: F.black, fontSize: 36, letterSpacing: 6 }} selectable>{code || '—'}</Text>
      <Muted>Department chiefs put their department in the zone with this code (Admin → Zones).</Muted>
      <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
        <View style={{ flexGrow: 1, flexBasis: 150 }}><Btn tone="outline" icon="share" label="Send code" onPress={() => Share.share({ message: `Put your department in the FULLCHARGE zone "${zone.name}": Admin → Zones → code ${code}` })} /></View>
        <View style={{ flexGrow: 1, flexBasis: 150 }}><Btn tone="danger" icon="x" label="New code" onPress={() => ask('Make a new code?', 'The old code stops working. Departments already in stay in.', 'New code', async () => setCode(await newInvite(zone.id)))} /></View>
      </View>
      {depts === null ? <Btn tone="outline" icon="users" label="Show departments and members" onPress={() => load()} /> : (<>
        <Text style={[st.body, { fontWeight: '700', marginTop: 8 }]}>Departments {depts.length}</Text>
        {depts.map((d) => (
          <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[st.body, { flex: 1 }]}>{d.name}</Text>
            <Btn size="sm" tone="danger" icon="x" label="Remove" onPress={() => ask(`Remove ${d.name}?`, 'They stop getting this zone’s scenes and preplans, and the zone stops getting theirs.', 'Remove', () => deptLeaveZone(d.id, zone.id))} />
          </View>
        ))}
        <Text style={[st.body, { fontWeight: '700', marginTop: 8 }]}>People who joined directly {members?.length ?? 0}</Text>
        {(members ?? []).map((m) => (
          <View key={m.user_id} style={{ gap: 4 }}>
            <Text style={st.body}>{m.unit || 'Unit not set'} · {m.email}{m.is_admin ? ' · Admin' : ''}</Text>
            <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
              <Btn size="sm" tone="outline" label={m.is_admin ? 'Remove admin' : 'Make admin'} disabled={m.is_admin && admins <= 1} reason="A zone needs at least one admin."
                onPress={() => run(() => setAdmin(zone.id, m.user_id, !m.is_admin))} />
              {m.user_id !== me && <Btn size="sm" tone="danger" label="Remove" onPress={() => ask('Remove from the zone?', `${m.unit || m.email} stops seeing this zone.`, 'Remove', () => removeMember(zone.id, m.user_id))} />}
            </View>
          </View>
        ))}
      </>)}
      <Input label="Zone name" value={name} onChangeText={setName} />
      <Btn tone="outline" label="Save name" disabled={name.trim().length < 2 || name === zone.name} reason="Change the name first." onPress={() => run(() => renameZone(zone.id, name))} />
    </Disclose>
  );
}
