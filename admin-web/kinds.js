// Same lists as src/lib/preplans-core.ts (a unit test checks they match).
export const PREPLAN_KINDS = [
  { key: 'target_hazard', label: 'Target hazard' },
  { key: 'charging', label: 'Charging site' },
  { key: 'bess', label: 'Battery storage (BESS)' },
  { key: 'other', label: 'Other' },
];
export const SPOT_KINDS = [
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
export const OPEN_ZONE_ID = '00000000-0000-0000-0000-0000000000be';
export const PHOTO_MAX_W = 1280;
export const PHOTO_QUALITY = 0.55;
export const PDF_MAX_BYTES = 15 * 1024 * 1024;

// Same as markLevelForZoom in src/lib/preplans-core.ts (a unit test checks they match).
export function markLevelForZoom(zoom) {
  if (zoom >= 17) return 'full';
  if (zoom >= 14) return 'dots';
  return 'site';
}
