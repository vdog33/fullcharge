// Same lists as src/lib/preplans-core.ts (a unit test checks they match).
export const PREPLAN_KINDS = [
  { key: 'target_hazard', label: 'Target hazard' },
  { key: 'charging', label: 'Charging site' },
  { key: 'bess', label: 'Battery storage (BESS)' },
  { key: 'other', label: 'Other' },
];
// sym = the map symbol (NFPA 170-style letter); group = the quick-view group (shut-offs · hazards · access · water).
export const SPOT_KINDS = [
  { key: 'elec_shutoff', label: 'Electrical shut-off', short: 'ELEC OFF', sym: 'E', group: 'shutoff', color: '#FFD60A' },
  { key: 'charger_shutoff', label: 'Charger shut-off (EPO)', short: 'EPO', sym: 'EPO', group: 'shutoff', color: '#FFD60A' },
  { key: 'gas_shutoff', label: 'Gas shut-off', short: 'GAS OFF', sym: 'G', group: 'shutoff', color: '#F59E0B' },
  { key: 'water_shutoff', label: 'Water / sprinkler shut-off', short: 'H2O OFF', sym: 'W', group: 'shutoff', color: '#4FC3F7' },
  { key: 'battery', label: 'Battery / BESS', short: 'BATT', sym: 'B', group: 'hazard', color: '#FF6B5E' },
  { key: 'charger', label: 'Charger', short: 'CHGR', sym: 'C', group: 'hazard', color: '#4FC3F7' },
  { key: 'hazard', label: 'Hazard', short: 'HAZ', sym: '!', group: 'hazard', color: '#FF6B5E' },
  { key: 'knox', label: 'Knox box', short: 'KNOX', sym: 'K', group: 'access', color: '#FFFFFF' },
  { key: 'entrance', label: 'Entrance / gate', short: 'GATE', sym: 'GATE', group: 'access', color: '#7EE2A0' },
  { key: 'hydrant', label: 'Hydrant', short: 'HYD', sym: 'H', group: 'water', color: '#4FC3F7' },
  { key: 'fdc', label: 'FDC', short: 'FDC', sym: 'FDC', group: 'water', color: '#FFFFFF' },
  { key: 'riser', label: 'Sprinkler riser / control valve', short: 'RISER', sym: 'R', group: 'water', color: '#4FC3F7' },
  { key: 'alarm_panel', label: 'Fire alarm panel', short: 'FACP', sym: 'FACP', group: 'water', color: '#FF6B5E' },
  { key: 'staging', label: 'Staging', short: 'STAGE', sym: 'S', group: 'other', color: '#7EE2A0' },
  { key: 'other', label: 'Other', short: 'NOTE', sym: 'i', group: 'other', color: '#C8C8C8' },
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
