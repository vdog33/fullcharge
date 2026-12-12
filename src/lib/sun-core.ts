// Day or night at a place and time — worked out on the device (NOAA solar position), so it works offline.
// Used to pick the isolation-zone plume (day vs night values). No React Native imports: tested in scripts/logic.test.ts.

const RAD = Math.PI / 180;

/** Sun height above the horizon in degrees (negative = below). NOAA low-precision formula, good to ~0.1°. */
export function sunElevationDeg(lat: number, lng: number, when: Date): number {
  const jd = when.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0; // days since J2000
  const L = (280.46 + 0.9856474 * n) % 360; // mean longitude
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD; // mean anomaly
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const eps = (23.439 - 0.0000004 * n) * RAD; // obliquity
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24; // hours
  const lst = (gmst * 15 + lng) * RAD;
  const ha = lst - ra;
  const el = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha));
  return el / RAD;
}

/** Night = the sun has set (top edge below the horizon, with refraction: −0.833°). */
export const SUNSET_DEG = -0.833;
export function isNightAt(lat: number, lng: number, when: Date = new Date()): boolean {
  return sunElevationDeg(lat, lng, when) < SUNSET_DEG;
}

export type NightSource = 'auto' | 'manual';

/**
 * The crew flips the Day/Night switch. Flipping it to what the sun says puts it back on Auto,
 * so there is never a separate "reset" button to find.
 */
export function flipNight(want: boolean, autoNight: boolean | null): { night: boolean; source: NightSource } {
  return { night: want, source: autoNight !== null && want === autoNight ? 'auto' : 'manual' };
}
