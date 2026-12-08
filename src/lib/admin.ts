// Admin (zone chiefs): members, admin rights, invite code, zone name. The server checks every call
// (supabase/migrations/0013_zone_admin.sql) — this file only asks.
import { supabase } from './supabase';
import { myGroups, ZoneGroup } from './zone-share';
import { canEditZone } from './preplans';

/** The computer version of Admin (same sign-in, same data). Deployed from admin-web/ by GitHub Actions. */
export const ADMIN_WEB_URL = 'https://vdog33.github.io/fullcharge/';

export type Member = { user_id: string; email: string; unit: string; is_admin: boolean; joined_at: string };

const need = () => { if (!supabase) throw new Error('Admin needs the live backend.'); return supabase; };
const msg = (e: { message?: string } | null) => { if (e) throw new Error(e.message?.replace(/^.*?: /, '') || 'Something went wrong — try again.'); };

/** Zones I can manage. */
export async function adminZones(): Promise<(ZoneGroup & { unit: string })[]> {
  const g = await myGroups();
  const ok = await Promise.all(g.map((z) => canEditZone(z.id).catch(() => false)));
  return g.filter((_z, i) => ok[i]);
}
export async function zoneMembers(groupId: string): Promise<Member[]> {
  const { data, error } = await need().rpc('zone_admin_members', { p_group: groupId }); msg(error);
  return (data ?? []) as Member[];
}
export async function setAdmin(groupId: string, userId: string, admin: boolean) {
  const { error } = await need().rpc('zone_set_admin', { p_group: groupId, p_user: userId, p_admin: admin }); msg(error);
}
export async function removeMember(groupId: string, userId: string) {
  const { error } = await need().rpc('zone_remove_member', { p_group: groupId, p_user: userId }); msg(error);
}
export async function newInvite(groupId: string): Promise<string> {
  const { data, error } = await need().rpc('zone_new_invite', { p_group: groupId }); msg(error);
  return data as string;
}
export async function renameZone(groupId: string, name: string) {
  const { error } = await need().rpc('zone_rename', { p_group: groupId, p_name: name }); msg(error);
}
