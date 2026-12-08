// Preplans — load / save with Supabase, and keep a copy on the device so they show on the map with no signal.
// Members see approved preplans for their zones. Zone admins (chiefs) add, edit and approve.
// Any edit to an approved preplan sends it back to draft (server trigger) until a chief approves it again.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { myGroups, OPEN_ZONE_ID } from './zone-share';
import { allMediaOf } from './preplans-core';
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

/** Fetch every preplan I can see in my zones and save it for offline. Falls back to the saved copy with no signal. */
export async function refreshPreplans(): Promise<{ list: Preplan[]; offline: boolean }> {
  if (!supabase) return { list: await cachedPreplans(), offline: true };
  try {
    const ids = (await myGroups()).map((g) => g.id);
    if (!ids.length) return { list: [], offline: false };
    const { data, error } = await supabase.from('preplans').select('*').in('group_id', ids).order('name').limit(500);
    msg(error);
    mem = (data ?? []) as Preplan[];
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(mem)).catch(() => {});
    syncPreplanMedia(mem).catch(() => {}); // photos for my map areas, in the background
    return { list: mem, offline: false };
  } catch {
    return { list: await cachedPreplans(), offline: true };
  }
}

export async function getPreplan(id: string): Promise<Preplan | null> {
  const local = (await cachedPreplans()).find((p) => p.id === id) ?? null;
  if (!supabase) return local;
  try {
    const { data } = await supabase.from('preplans').select('*').eq('id', id).maybeSingle();
    return (data as Preplan | null) ?? local;
  } catch { return local; }
}

export type Draft = Omit<Preplan, 'id' | 'status' | 'updated_at' | 'approved_at'> & { id?: string };

/** Save as a draft (new or edited). Drafts never show on scene. */
export async function savePreplan(p: Draft): Promise<Preplan> {
  const sb = need();
  const { data: u } = await sb.auth.getUser();
  if (!u.user && p.group_id !== OPEN_ZONE_ID) throw new Error('Sign in first (Settings) — only zone chiefs can add preplans.');
  const row = { group_id: p.group_id, kind: p.kind, name: p.name.trim(), address: p.address.trim(), lat: p.lat, lng: p.lng,
    notes: p.notes, spots: p.spots, docs: p.docs ?? [], contacts: p.contacts.map((c) => ({ label: c.label.trim(), phone: c.phone.trim() })) };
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

/** Can I add / edit preplans in this zone? (Zone admin, or anyone in the open beta zone.) */
export async function canEditZone(groupId: string): Promise<boolean> {
  if (groupId === OPEN_ZONE_ID) return true;
  if (!supabase) return false;
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return false;
  const { data } = await supabase.from('zone_members').select('is_admin').eq('group_id', groupId).eq('user_id', u.user.id).maybeSingle();
  return !!(data as { is_admin?: boolean } | null)?.is_admin;
}
