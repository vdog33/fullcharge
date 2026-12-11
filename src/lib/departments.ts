// Departments: own their preplans. Crews join with the department code; a department chief puts the whole
// department into zones with the zone's invite code. The server checks every call (migration 0014).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export type Department = { id: string; name: string; join_code: string; is_admin: boolean; zones: { id: string; name: string }[]; is_hazmat?: boolean };
export type DeptMember = { user_id: string; email: string; is_admin: boolean; joined_at: string };

const CACHE = 'fullcharge.myDepartments.v1';
const need = () => { if (!supabase) throw new Error('Departments need the live backend.'); return supabase; };
const msg = (e: { message?: string } | null) => { if (e) throw new Error(e.message?.replace(/^.*?: /, '') || 'Something went wrong — try again.'); };

/** My departments (saved on the device too, so offline rules still know which preplans are "ours"). */
export async function myDepartments(): Promise<Department[]> {
  if (!supabase) return cachedDepartments();
  try {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return [];
    const { data, error } = await supabase.rpc('my_departments'); msg(error);
    const list = (data ?? []) as Department[];
    await AsyncStorage.setItem(CACHE, JSON.stringify(list)).catch(() => {});
    return list;
  } catch { return cachedDepartments(); }
}
export async function cachedDepartments(): Promise<Department[]> {
  try { return JSON.parse((await AsyncStorage.getItem(CACHE)) ?? '[]') as Department[]; } catch { return []; }
}

export async function createDepartment(name: string) {
  const { data, error } = await need().rpc('create_department', { p_name: name }); msg(error);
  return (data as { id: string; join_code: string }[])[0];
}
export async function joinDepartment(code: string) { const { error } = await need().rpc('join_department', { p_code: code }); msg(error); }
export async function leaveDepartment(id: string) {
  const sb = need(); const { data: u } = await sb.auth.getUser();
  const { error } = await sb.from('department_members').delete().eq('department_id', id).eq('user_id', u.user?.id ?? ''); msg(error);
}
export async function deptJoinZone(deptId: string, zoneCode: string) { const { error } = await need().rpc('department_join_zone', { p_department: deptId, p_zone_code: zoneCode }); msg(error); }
export async function deptLeaveZone(deptId: string, zoneId: string) { const { error } = await need().rpc('department_leave_zone', { p_department: deptId, p_zone: zoneId }); msg(error); }
export async function deptMembers(deptId: string): Promise<DeptMember[]> {
  const { data, error } = await need().rpc('dept_admin_members', { p_department: deptId }); msg(error);
  return (data ?? []) as DeptMember[];
}
export async function setDeptAdmin(deptId: string, userId: string, admin: boolean) { const { error } = await need().rpc('dept_set_admin', { p_department: deptId, p_user: userId, p_admin: admin }); msg(error); }
export async function removeDeptMember(deptId: string, userId: string) { const { error } = await need().rpc('dept_remove_member', { p_department: deptId, p_user: userId }); msg(error); }
export async function newDeptCode(deptId: string): Promise<string> { const { data, error } = await need().rpc('dept_new_code', { p_department: deptId }); msg(error); return data as string; }
export async function renameDept(deptId: string, name: string) { const { error } = await need().rpc('dept_rename', { p_department: deptId, p_name: name }); msg(error); }
export async function setDeptHazmat(deptId: string, hazmat: boolean) { const { error } = await need().rpc('dept_set_hazmat', { p_department: deptId, p_hazmat: hazmat }); msg(error); }
