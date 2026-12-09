import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Btn, Card, H1, H2, Input, LinkRow, Muted, Screen, Toggle, st } from '../../src/components/ui';
import { useAuth } from '../../src/lib/auth';
import { getSettings, setSettings } from '../../src/lib/history';
import { DATA_VERSION } from '../../src/data/catalog';
import { USE_MOCKS, BACKEND_READY } from '../../src/config';
import { commandOn, getSetup, setSetup, SetupState } from '../../src/lib/setup';
import { Department, joinDepartment, leaveDepartment, myDepartments } from '../../src/lib/departments';
import { refreshPreplans } from '../../src/lib/preplans';

export default function Settings() {
  const r = useRouter();
  const { user, sendCode, verifyCode, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false); // one request at a time: a double tap sent two sign-ups ("Database error saving new user")
  const [share, setShare] = useState(false);
  useEffect(() => { getSettings().then((s) => setShare(s.sharePhotos)); }, []);

  return (
    <Screen>
      <H1>Settings</H1>
      <LinkRow icon="check" title="Scene-ready setup" sub="Role, cut sheets, VIN decoder, map areas, airplane test" onPress={() => r.push('/setup')} />
      <LinkRow icon="dl" title="Downloads (data packs)" onPress={() => r.push('/settings/downloads')} />

      <CommandRow />

      <H2>Camera ID</H2>
      <Toggle label="Share ID photos to improve matching" sub="Off: only the match + your correction are logged. Avoid faces and plates in frame."
        value={share} onChange={(v) => { setShare(v); setSettings({ sharePhotos: v }); }} />

      <H2 sub="Not needed on scene. Links your ID feedback across devices.">Account (optional)</H2>
      {user ? (
        <Card>
          <Text style={st.body}>Signed in: {user.email}</Text>
          <Btn tone="outline" size="sm" label="Sign out" onPress={signOut} />
        </Card>
      ) : (
        <>
          <Input label="Email" placeholder="name@department.gov" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
            textContentType="emailAddress" value={email} onChangeText={setEmail} />
          {sent && <Input label="Code from the email" placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" maxLength={8} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} />}
          {!sent
            ? <Btn label={busy ? 'Sending…' : 'Email me a code'} disabled={!email.includes('@') || busy} reason={busy ? 'Sending the code…' : 'Type your email first.'}
                onPress={async () => { if (busy) return; setBusy(true); setMsg(''); try { await sendCode(email.trim()); setSent(true); if (USE_MOCKS) setMsg('Mock mode: code is 123456'); } catch (e) { setMsg((e as Error).message); } setBusy(false); }} />
            : <Btn label={busy ? 'Signing in…' : 'Sign in'} disabled={code.length < 6 || busy} reason={busy ? 'Signing in…' : 'Type the code from the email (6–8 digits).'}
                onPress={async () => { if (busy) return; setBusy(true); setMsg(''); try { await verifyCode(email.trim(), code.trim()); } catch (e) { setMsg((e as Error).message); } setBusy(false); }} />}
          {!!msg && <Muted>{msg}</Muted>}
        </>
      )}

      {user && <DepartmentRow />}

      <H2>About</H2>
      <Muted>Data {DATA_VERSION} · {USE_MOCKS ? 'mock mode' : BACKEND_READY ? 'live backend' : 'offline only'}</Muted>
    </Screen>
  );
}

/** Command view button on Home — on for every role by default. */
function CommandRow() {
  const [s, setS] = useState<SetupState | null>(null);
  useEffect(() => { getSetup().then(setS); }, []);
  if (!s) return null;
  return <Toggle label="Command view" sub="Home button: map + cut sheet / ERG side by side on iPad, zone scenes on top."
    value={commandOn(s)} onChange={async (v) => { await setSetup({ commandView: v }); setS(await getSetup()); }} />;
}

/** Your department: join with the code your chief gives you (rig iPads and personal phones alike). It brings your
 *  department's zones (scenes, alerts) and preplans onto this device. */
function DepartmentRow() {
  const [list, setList] = useState<Department[] | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => myDepartments().then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  return (
    <>
      <H2 sub="Brings your department's zones and preplans onto this device.">Department</H2>
      {list?.map((d) => (
        <Card key={d.id}>
          <Text style={[st.body, { fontWeight: '700' }]}>{d.name}{d.is_admin ? ' · Admin' : ''}</Text>
          <Muted>{d.zones.length ? `Zones: ${d.zones.map((z) => z.name).join(', ')}` : 'Not in a zone yet'}</Muted>
          <Btn tone="danger" size="sm" label="Leave department" onPress={async () => { try { await leaveDepartment(d.id); await load(); } catch (e) { setMsg((e as Error).message); } }} />
        </Card>
      ))}
      {list && !list.length && (
        <>
          <Input label="Department code" placeholder="6 letters from your chief" autoCapitalize="characters" maxLength={6} value={code} onChangeText={setCode} />
          <Btn label="Join my department" disabled={code.trim().length < 6} reason="Type the 6-letter code."
            onPress={async () => { setMsg(''); try { await joinDepartment(code); setCode(''); await load(); refreshPreplans().catch(() => {}); } catch (e) { setMsg((e as Error).message); } }} />
        </>
      )}
      {!!msg && <Muted>{msg}</Muted>}
    </>
  );
}
