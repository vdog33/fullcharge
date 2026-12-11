// Request hazmat on a shared scene (migration 0016). A hazmat team is a department whose chief ticked
// "We're a hazmat team". Requesting gives that team this one scene — map, zone, wind, cut sheet / preplan,
// check-ins — and alerts their phones. Access ends when the scene is cleared or times out.
import { supabase } from './supabase';
import { myPushToken } from './push';

export type HazmatTeam = { id: string; name: string };
export type HazmatRequest = { department_id: string; name: string; created_at: string };

const need = () => { if (!supabase) throw new Error('Needs the live backend and signal.'); return supabase; };
const msg = (e: { message?: string } | null) => { if (e) throw new Error(e.message?.replace(/^.*?: /, '') || 'Something went wrong — try again.'); };

let teamsCache: HazmatTeam[] = [];
export async function hazmatTeams(): Promise<HazmatTeam[]> {
  const sb = need();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error('Sign in first (Settings) to send a scene to hazmat.');
  const { data, error } = await sb.rpc('hazmat_teams'); msg(error);
  teamsCache = (data ?? []) as HazmatTeam[];
  return teamsCache;
}

export async function requestHazmat(incidentId: string, departmentId: string) {
  const { error } = await need().rpc('request_hazmat', { p_incident: incidentId, p_department: departmentId, p_sender_token: myPushToken() }); msg(error);
}

/** Teams already requested on this scene (names from the team list when we have it). */
export async function requestsFor(incidentId: string): Promise<HazmatRequest[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('incident_requests').select('department_id, created_at').eq('incident_id', incidentId).order('created_at');
  if (error) return [];
  if (!teamsCache.length) await hazmatTeams().catch(() => []);
  return (data ?? []).map((r: { department_id: string; created_at: string }) => ({ ...r, name: teamsCache.find((t) => t.id === r.department_id)?.name ?? 'Hazmat team' }));
}

/** Scenes my hazmat team was requested to (so they show in ACTIVE / the zone banner). */
export async function requestedToMe(): Promise<string[]> {
  if (!supabase) return [];
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return [];
  const { data } = await supabase.from('incident_requests').select('incident_id').limit(50);
  return (data ?? []).map((r: { incident_id: string }) => r.incident_id);
}
