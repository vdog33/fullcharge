// Preplans — load / save with Supabase, and keep a copy on the device so they show on the map with no signal.
// A department owns its preplans. I see approved preplans of my own department and of every department in a zone
// with mine (the database decides — migration 0014). Department admins (chiefs) add, edit and approve.
// Any edit to an approved preplan sends it back to draft (server trigger) until a chief approves it again.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { OPEN_ZONE, OPEN_ZONE_ID } from './zone-share';
import { myDepartments } from './departments';
import { allMediaOf, DETAILS_LIVE } from './preplans-core';
import type { Preplan } from './preplans-core';
import { syncPreplanMedia } from './preplan-media';

const CACHE_KEY = 'fullcharge.preplans.v1';
let mem: Preplan[] | null = null;

const msg = (e: { message?: string } | null) => { if (e) throw new Error(e.message?.replace(/^.*?: /, '') || 'Something went wrong — try again.'); };
const need = () => { if (!supabase) throw new Error('Preplans need the live backend.'); return supabase; };

/** What's on the device right now (works offline). */
export async function cachedPreplans(): Promise<Preplan[]> {
  if (mem) return mem;
  try { mem = JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? '[]') as Preplan[]; } catch { mem = []; }
  return mem;
}

/** Fetch every preplan I'm allowed to see and save it for offline. Falls back to the saved copy with no signal. */
export async function refreshPreplans(): Promise<{ list: Preplan[]; offline: boolean }> {
  if (!supabase) return { list: await cachedPreplans(), offline: true };
  try {
    await myDepartments(); // keeps "which department is mine" current for the offline rules
    const { data, error } = await supabase.from('preplans').select('*, departments(name)').order('name').limit(2000);
    msg(error);
    mem = (data ?? []) as Preplan[];
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(mem)).catch(() => {});
    syncPreplanMedia(mem).catch(() => {}); // own department: photos + PDFs; zone departments: photos — in the background
    return { list: mem, offline: false };
  } catch {
    return { list: await cachedPreplans(), offline: true };
  }
}

export async function getPreplan(id: string): Promise<Preplan | null> {
  const local = (await cachedPreplans()).find((p) => p.id === id) ?? null;
  if (!supabase) return local;
  try {
    const { data } = await supabase.from('preplans').select('*, departments(name)').eq('id', id).maybeSingle();
    return (data as Preplan | null) ?? local;
  } catch { return local; }
}

export type Draft = Omit<Preplan, 'id' | 'status' | 'updated_at' | 'approved_at' | 'departments'> & { id?: string };

/** Save as a draft (new or edited). Drafts never show on scene. */
export async function savePreplan(p: Draft): Promise<Preplan> {
  const sb = need();
  const { data: u } = await sb.auth.getUser();
  if (!u.user && p.group_id !== OPEN_ZONE_ID) throw new Error('Sign in first (Settings) — only department chiefs can add preplans.');
  const row = { department_id: p.department_id ?? null, group_id: p.department_id ? null : p.group_id ?? null, kind: p.kind, name: p.name.trim(), address: p.address.trim(), lat: p.lat, lng: p.lng,
    notes: p.notes, spots: p.spots, docs: p.docs ?? [], contacts: p.contacts.map((c) => ({ label: c.label.trim(), phone: c.phone.trim(), ...(c.role ? { role: c.role } : {}) })),
    // Site details only once migration 0017 (preplans.details) is on the live database.
    ...(DETAILS_LIVE ? { details: p.details ?? {} } : {}) };
  const q = p.id
    ? sb.from('preplans').update({ ...row, status: 'draft' }).eq('id', p.id).select('*').single()
    : sb.from('preplans').insert({ ...row, created_by: u.user?.id ?? null }).select('*').single();
  const { data, error } = await q;
  msg(error);
  refreshPreplans().catch(() => {});
  return data as Preplan;
}

/** A chief has checked it: it now shows on the map and in command view for the whole zone. */
export async function approvePreplan(id: string): Promise<void> {
  const { error } = await need().from('preplans').update({ status: 'approved' }).eq('id', id);
  msg(error);
  await refreshPreplans();
}

export async function deletePreplan(id: string): Promise<void> {
  // files first — storage access follows the preplan row
  const p = (await cachedPreplans()).find((x) => x.id === id);
  const paths = p ? allMediaOf(p).map((m) => m.path) : [];
  if (paths.length) await need().storage.from('preplan-media').remove(paths).catch(() => {});
  const { error } = await need().from('preplans').delete().eq('id', id);
  msg(error);
  await refreshPreplans();
}

/** Can I add / edit preplans in this zone? (Zone admin, or anyone in the open beta zone.) Old zone-owned preplans only. */
export async function canEditZone(groupId: string): Promise<boolean> {
  if (groupId === OPEN_ZONE_ID) return true;
  if (!supabase) return false;
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return false;
  const { data } = await supabase.from('zone_members').select('is_admin').eq('group_id', groupId).eq('user_id', u.user.id).maybeSingle();
  return !!(data as { is_admin?: boolean } | null)?.is_admin;
}

/** Departments I can add preplans for (I'm their admin), plus the open beta zone while in beta. */
export type Owner = { kind: 'department'; id: string; name: string } | { kind: 'zone'; id: string; name: string };
export async function myPreplanOwners(): Promise<Owner[]> {
  const depts = (await myDepartments().catch(() => [])).filter((d) => d.is_admin).map((d): Owner => ({ kind: 'department', id: d.id, name: d.name }));
  return OPEN_ZONE ? [...depts, { kind: 'zone', id: OPEN_ZONE_ID, name: 'Beta test zone (open)' }] : depts;
}

/** Can I edit this preplan? Its department's admin (or, for old zone-owned ones, the zone's admin). */
export async function canEditPreplan(p: Pick<Preplan, 'department_id' | 'group_id'>): Promise<boolean> {
  if (p.department_id) return (await myDepartments().catch(() => [])).some((d) => d.id === p.department_id && d.is_admin);
  return p.group_id ? canEditZone(p.group_id) : false;
}
