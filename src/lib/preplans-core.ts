// Preplans — pure logic (no React Native): kinds, checks, nearby, phone links. Unit-tested in scripts/logic.test.ts.
// A preplan is the chief's own words and marks. The app never writes or changes preplan content.
import { distanceM } from './geo.ts';
import type { LatLng } from './geo.ts';

export type PreplanKind = 'target_hazard' | 'charging' | 'bess' | 'other';
export type SpotKind =
  | 'elec_shutoff' | 'charger_shutoff' | 'battery' | 'charger' | 'gas_shutoff' | 'water_shutoff'
  | 'knox' | 'fdc' | 'hydrant' | 'entrance' | 'staging' | 'hazard' | 'other';

/** A file in the preplan-media bucket: <preplan id>/<name>. bytes lets the app plan storage before downloading. */
export type Media = { path: string; bytes: number; label?: string };
export type Spot = { id: string; kind: SpotKind; label: string; lat: number; lng: number; note?: string; photo?: Media };
export type Contact = { label: string; phone: string };
export type Preplan = {
  id: string; department_id?: string | null; group_id?: string | null; kind: PreplanKind; name: string; address: string; lat: number; lng: number;
  notes: string; spots: Spot[]; contacts: Contact[]; docs?: Media[]; status: 'draft' | 'approved';
  approved_at?: string | null; updated_at: string;
  /** Owning department's name (joined in by the query). */
  departments?: { name: string } | null;
};
export const ownerName = (p: Pick<Preplan, 'departments'>) => p.departments?.name ?? '';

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
export function checkPreplan(p: Pick<Preplan, 'name' | 'lat' | 'lng' | 'spots' | 'contacts' | 'notes'> & { docs?: Media[] }): string[] {
  const out: string[] = [];
  if ((p.docs?.length ?? 0) > 6) out.push('Too many PDFs (6 max).');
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

// ---- Offline photos / PDFs ----
// Text and pins (a few KB each) are always kept for every preplan you can see. Files:
//  * your OWN department's approved preplans: every photo and every PDF, saved ahead;
//  * preplans from other departments in your zones: every photo saved ahead; PDFs when opened;
//  * the preplan on your scene: everything, right away (preplan-media.ensureAllFor).
// All under one budget so an iPad can't fill up; your own department goes first.
export type Box = { n: number; s: number; e: number; w: number };
export const MEDIA_BUDGET_BYTES = 300 * 1024 * 1024;
export const PHOTO_MAX_W = 1280;     // px — enough to read a breaker label
export const PHOTO_QUALITY = 0.55;   // JPEG — ~150–250 KB a photo
export const PDF_MAX_BYTES = 15 * 1024 * 1024;

const inBox = (b: Box, lat: number, lng: number) => lat <= b.n && lat >= b.s && lng <= b.e && lng >= b.w;
export const preplanInAreas = (p: Pick<Preplan, 'lat' | 'lng' | 'spots'>, areas: Box[]) =>
  areas.some((b) => inBox(b, p.lat, p.lng) || p.spots.some((s) => inBox(b, s.lat, s.lng)));

export const photosOf = (p: Pick<Preplan, 'spots'>) => p.spots.flatMap((s) => (s.photo ? [s.photo] : []));
export const allMediaOf = (p: Pick<Preplan, 'spots' | 'docs'>) => [...photosOf(p), ...(p.docs ?? [])];
const isMine = (p: Pick<Preplan, 'department_id'>, myDepts: string[]) => !!p.department_id && myDepts.includes(p.department_id);

/** Files to keep on this iPad, in priority order: own department (photos + PDFs), then zone departments' photos. */
export function wantedMedia(list: Preplan[], myDepts: string[]): Media[] {
  const ok = list.filter((p) => p.status === 'approved');
  return [...ok.filter((p) => isMine(p, myDepts)).flatMap(allMediaOf), ...ok.filter((p) => !isMine(p, myDepts)).flatMap(photosOf)];
}

/** Which files to download now, never over budget. `have` = paths already on the iPad. */
export function prefetchPlan(list: Preplan[], myDepts: string[], have: Set<string>, budget = MEDIA_BUDGET_BYTES): { get: Media[]; keepBytes: number; skipped: number } {
  let used = 0, skipped = 0;
  const get: Media[] = [];
  const seen = new Set<string>();
  for (const m of wantedMedia(list, myDepts)) {
    if (seen.has(m.path)) continue;
    seen.add(m.path);
    if (used + m.bytes > budget) { skipped++; continue; }
    used += m.bytes;
    if (!have.has(m.path)) get.push(m);
  }
  return { get, keepBytes: used, skipped };
}

/** Saved files no longer needed (preplan gone or no longer visible, photo replaced). PDFs someone opened are kept
 *  while their preplan still exists. */
export function staleMedia(have: string[], list: Preplan[], myDepts: string[], keepAlso: string[] = []): string[] {
  const keep = new Set([...keepAlso, ...wantedMedia(list, myDepts).map((m) => m.path), ...list.flatMap((p) => (p.docs ?? []).map((d) => d.path))]);
  return have.filter((h) => !keep.has(h));
}

/** "180 KB", "3.2 MB" */
export const sizeLabel = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

// ---- How much to draw at each zoom (so zooming out to see the big picture doesn't fill the map with tags) ----
// 'full'  = close in: every spot with its words ("ELEC OFF Main disconnect") — the working view
// 'dots'  = block level: site tag + a small coloured dot per spot, no words
// 'site'  = city level: one small "P" per preplanned site, no spots
export type MarkLevel = 'full' | 'dots' | 'site';
/** latDelta = how many degrees of latitude the map shows top to bottom (react-native-maps region). */
export function markLevel(latDelta: number): MarkLevel {
  if (latDelta <= 0.006) return 'full';   // ~650 m top to bottom
  if (latDelta <= 0.04) return 'dots';    // ~4.5 km
  return 'site';
}
/** Same rule for web maps, which use zoom numbers (Leaflet / Google style). */
export function markLevelForZoom(zoom: number): MarkLevel {
  if (zoom >= 17) return 'full';
  if (zoom >= 14) return 'dots';
  return 'site';
}

/** Closest first. Without a location, keeps the given (name) order. */
export function byDistance<T extends Pick<Preplan, 'lat' | 'lng' | 'spots'>>(list: T[], at: LatLng | null): (T & { distM: number | null })[] {
  if (!at) return list.map((p) => ({ ...p, distM: null }));
  return list.map((p) => ({ ...p, distM: distanceTo(p, at) })).sort((a, b) => a.distM - b.distM);
}
/** "350 ft", "2.4 mi" */
export const distLabel = (m: number) => (m < 300 ? `${Math.round(m * 3.28084 / 10) * 10} ft` : `${(m / 1609.34).toFixed(m < 16093 ? 1 : 0)} mi`);

// ---- Which spots get a word tag on the map (the rest are coloured dots, still tappable) ----
/** Greedy, in list order (pass sortSpots order: shut-offs first): a spot gets a tag only if no tag already placed is
 *  closer than one tag's size on screen. `pxPerDegLat` = map height in px ÷ latitude degrees shown.
 *  `always` = a spot that keeps its tag no matter what (the one you just tapped). Pure, so it's testable. */
export function labelSpots<T extends { id: string; lat: number; lng: number }>(spots: T[], pxPerDegLat: number,
  opts: { boxW?: number; boxH?: number; always?: string | null } = {}): Set<string> {
  const { boxW = 96, boxH = 44, always } = opts;
  const out = new Set<string>();
  if (!(pxPerDegLat > 0)) return out;
  const placed: { x: number; y: number }[] = [];
  const at = (s: T) => ({ x: s.lng * pxPerDegLat * Math.cos((s.lat * Math.PI) / 180), y: -s.lat * pxPerDegLat });
  const order = always ? [...spots.filter((s) => s.id === always), ...spots.filter((s) => s.id !== always)] : spots;
  for (const s of order) {
    const p = at(s);
    if (s.id !== always && placed.some((q) => Math.abs(q.x - p.x) < boxW && Math.abs(q.y - p.y) < boxH)) continue;
    out.add(s.id); placed.push(p);
  }
  return out;
}
