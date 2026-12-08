// Preplans — pure logic (no React Native): kinds, checks, nearby, phone links. Unit-tested in scripts/logic.test.ts.
// A preplan is the chief's own words and marks. The app never writes or changes preplan content.
import { distanceM } from './geo.ts';
import type { LatLng } from './geo.ts';

export type PreplanKind = 'target_hazard' | 'charging' | 'bess' | 'other';
export type SpotKind =
  | 'elec_shutoff' | 'charger_shutoff' | 'battery' | 'charger' | 'gas_shutoff' | 'water_shutoff'
  | 'knox' | 'fdc' | 'hydrant' | 'entrance' | 'staging' | 'hazard' | 'other';

export type Spot = { id: string; kind: SpotKind; label: string; lat: number; lng: number; note?: string };
export type Contact = { label: string; phone: string };
export type Preplan = {
  id: string; group_id: string; kind: PreplanKind; name: string; address: string; lat: number; lng: number;
  notes: string; spots: Spot[]; contacts: Contact[]; status: 'draft' | 'approved';
  approved_at?: string | null; updated_at: string;
};

export const PREPLAN_KINDS: { key: PreplanKind; label: string }[] = [
  { key: 'target_hazard', label: 'Target hazard' },
  { key: 'charging', label: 'Charging site' },
  { key: 'bess', label: 'Battery storage (BESS)' },
  { key: 'other', label: 'Other' },
];

/** Map marks. `short` is the text on the map pin (always shown with the colour — never colour alone). */
export const SPOT_KINDS: { key: SpotKind; label: string; short: string; color: string }[] = [
  { key: 'elec_shutoff', label: 'Electrical shut-off', short: 'ELEC OFF', color: '#FFD60A' },
  { key: 'charger_shutoff', label: 'Charger shut-off (EPO)', short: 'EPO', color: '#FFD60A' },
  { key: 'battery', label: 'Battery / BESS', short: 'BATT', color: '#FF6B5E' },
  { key: 'charger', label: 'Charger', short: 'CHGR', color: '#4FC3F7' },
  { key: 'gas_shutoff', label: 'Gas shut-off', short: 'GAS OFF', color: '#F59E0B' },
  { key: 'water_shutoff', label: 'Water / sprinkler shut-off', short: 'H2O OFF', color: '#4FC3F7' },
  { key: 'knox', label: 'Knox box', short: 'KNOX', color: '#FFFFFF' },
  { key: 'fdc', label: 'FDC', short: 'FDC', color: '#FFFFFF' },
  { key: 'hydrant', label: 'Hydrant', short: 'HYD', color: '#4FC3F7' },
  { key: 'entrance', label: 'Entrance / gate', short: 'GATE', color: '#7EE2A0' },
  { key: 'staging', label: 'Staging', short: 'STAGE', color: '#7EE2A0' },
  { key: 'hazard', label: 'Hazard', short: 'HAZ', color: '#FF6B5E' },
  { key: 'other', label: 'Other', short: 'NOTE', color: '#C8C8C8' },
];
export const spotKind = (k: string) => SPOT_KINDS.find((s) => s.key === k) ?? SPOT_KINDS[SPOT_KINDS.length - 1];
export const kindLabel = (k: string) => PREPLAN_KINDS.find((p) => p.key === k)?.label ?? 'Preplan';

/** Shut-offs first — on scene that's what people look for. */
const ORDER: SpotKind[] = ['elec_shutoff', 'charger_shutoff', 'gas_shutoff', 'water_shutoff', 'battery', 'charger', 'knox', 'fdc', 'hydrant', 'entrance', 'staging', 'hazard', 'other'];
export const sortSpots = (s: Spot[]) => [...s].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.label.localeCompare(b.label));

/** Digits for a tel: link. Keeps a leading +; "(760) 555-0100 x12" → "7605550100,12" (comma = pause, then extension). */
export function telHref(phone: string): string | null {
  const m = phone.trim().match(/^(\+?)([\d\s().\-/]+?)(?:\s*(?:x|ext\.?|#)\s*(\d+))?$/i);
  if (!m) return null;
  const digits = m[2].replace(/\D/g, '');
  if (digits.length < 3 || digits.length > 15) return null;
  return `tel:${m[1]}${digits}${m[3] ? `,${m[3]}` : ''}`;
}

/** What's wrong before saving — empty list = OK. Plain words, shown as-is. */
export function checkPreplan(p: Pick<Preplan, 'name' | 'lat' | 'lng' | 'spots' | 'contacts' | 'notes'>): string[] {
  const out: string[] = [];
  if (p.name.trim().length < 2) out.push('Give it a name.');
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || (p.lat === 0 && p.lng === 0)) out.push('Put the site on the map.');
  if (p.notes.length > 4000) out.push('Notes are too long (4,000 characters max).');
  if (p.spots.length > 60) out.push('Too many spots (60 max).');
  if (p.contacts.length > 12) out.push('Too many contacts (12 max).');
  p.spots.forEach((s, i) => { if (!s.label.trim()) out.push(`Spot ${i + 1} needs a label.`); });
  p.contacts.forEach((c, i) => {
    if (!c.label.trim()) out.push(`Contact ${i + 1} needs a label (e.g. "Control room 24/7").`);
    if (!telHref(c.phone)) out.push(`Contact ${i + 1}: that phone number doesn't look right.`);
  });
  return out;
}

/** Closest point of a preplan to a spot on the map: the site pin or any of its marks. */
export function distanceTo(p: Pick<Preplan, 'lat' | 'lng' | 'spots'>, at: LatLng): number {
  return Math.min(distanceM(at, p), ...p.spots.map((s) => distanceM(at, s)));
}

/** Approved preplans within radiusM of a point, closest first. Drafts never show on scene. */
export function nearbyPreplans<T extends Pick<Preplan, 'lat' | 'lng' | 'spots' | 'status'>>(list: T[], at: LatLng, radiusM = 300): (T & { distM: number })[] {
  return list.filter((p) => p.status === 'approved')
    .map((p) => ({ ...p, distM: distanceTo(p, at) }))
    .filter((p) => p.distM <= radiusM)
    .sort((a, b) => a.distM - b.distM);
}

/** Scene ref for a preplan, stored in zone_incidents.vehicle_ref so the whole zone opens the same preplan. */
export const preplanRef = (id: string) => `preplan:${id}`;
export const preplanIdFromRef = (ref: string | null | undefined) => (ref?.startsWith('preplan:') ? ref.slice(8) : null);

/** Typo-tolerant-enough filter for the preplan list: every word must appear in name or address. */
export function matchPreplan(p: Pick<Preplan, 'name' | 'address'>, q: string): boolean {
  const hay = `${p.name} ${p.address}`.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
  return q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export const newSpotId = () => Math.random().toString(36).slice(2, 10);
