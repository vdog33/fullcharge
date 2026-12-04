// What powers this vehicle, from the VIN (NHTSA vPIC: electrification level + primary / secondary fuel type).
// Gives one plain verdict, whether there's a high-voltage system, and the ERG guide(s) to open.
// Pure — no React Native imports, unit-tested in node (scripts/logic.test.ts).
//
// ERG 2024: lithium-ion vehicle battery 147 (NiMH 171 — hybrids may be either) · hydrogen, CNG, LNG, propane: 115 ·
// gasoline / diesel: 128 · ethanol blends (E85 / flex fuel): 127.
// VIN data can be missing or wrong, and conversions (CNG, propane, EV swaps) aren't in it — always verify on scene.

export type PowerKind =
  | 'BEV' | 'PHEV' | 'HEV' | 'MHEV' | 'FCEV'
  | 'CNG' | 'LNG' | 'LPG' | 'H2'
  | 'GAS' | 'DIESEL' | 'FLEX'
  | 'UNKNOWN';

export type Power = {
  kind: PowerKind;
  title: string;          // big banner text, e.g. "ELECTRIC — HIGH VOLTAGE"
  line: string;           // one short line under it
  hv: boolean | null;     // high-voltage traction system listed? null = unknown
  alt: boolean;           // any alternative energy (electric, hybrid, gas fuel) — the app treats these as hazards
  guides: string[];       // ERG guide numbers to offer, most relevant first
};

export type PowerInput = { electrification?: string | null; fuelPrimary?: string | null; fuelSecondary?: string | null };

const has = (s: string | null | undefined, re: RegExp) => !!s && re.test(s);

export function powerFromVin({ electrification: e, fuelPrimary: f1, fuelSecondary: f2 }: PowerInput): Power {
  const fuels = [f1, f2].filter(Boolean).join(' / ');
  const anyFuel = (re: RegExp) => has(f1, re) || has(f2, re);

  // Electrified first — the electrification level is the most specific field.
  if (has(e, /fcev|fuel cell/i) || anyFuel(/fuel cell/i))
    return { kind: 'FCEV', title: 'HYDROGEN FUEL CELL — HIGH VOLTAGE', line: 'Hydrogen tanks + high-voltage battery.', hv: true, alt: true, guides: ['115', '147'] };
  if (has(e, /\bbev\b|battery electric/i) || (has(f1, /^electric/i) && !f2))
    return { kind: 'BEV', title: 'ELECTRIC — HIGH VOLTAGE', line: 'Battery electric vehicle.', hv: true, alt: true, guides: ['147'] };
  if (has(e, /phev|plug-?in/i))
    return { kind: 'PHEV', title: 'PLUG-IN HYBRID — HIGH VOLTAGE', line: `High-voltage battery + ${fuelWord(f1, f2) ?? 'fuel'} engine.`, hv: true, alt: true, guides: ['147', '128'] };
  if (has(e, /mild/i))
    return { kind: 'MHEV', title: 'MILD HYBRID — 48-VOLT BATTERY', line: 'Not high-voltage, but a large 48 V battery is still live.', hv: false, alt: true, guides: ['128'] };
  if (has(e, /hev|hybrid/i) || anyFuel(/^electric/i))
    return { kind: 'HEV', title: 'HYBRID — HIGH VOLTAGE', line: 'Hybrid battery: lithium-ion (147) or nickel-metal hydride (171). Check the sheet.', hv: true, alt: true, guides: ['147', '171'] };

  // Gas fuels — ERG 115 for all of them.
  if (anyFuel(/hydrogen/i))
    return { kind: 'H2', title: 'HYDROGEN FUEL', line: 'Compressed hydrogen tanks.', hv: null, alt: true, guides: ['115'] };
  if (anyFuel(/\bcng\b|compressed natural gas/i))
    return { kind: 'CNG', title: 'NATURAL GAS (CNG)', line: 'Compressed natural gas tanks.', hv: false, alt: true, guides: ['115'] };
  if (anyFuel(/\blng\b|liquefied natural gas/i))
    return { kind: 'LNG', title: 'LIQUEFIED NATURAL GAS (LNG)', line: 'Cryogenic natural gas tanks.', hv: false, alt: true, guides: ['115'] };
  if (anyFuel(/\blpg\b|propane|liquefied petroleum/i))
    return { kind: 'LPG', title: 'PROPANE (LPG)', line: 'Propane tank.', hv: false, alt: true, guides: ['115'] };

  // Not electric — only when a fuel IS listed. No fuel listed = unknown, never "not EV".
  if (anyFuel(/flex|e85|ethanol|methanol/i))
    return { kind: 'FLEX', title: 'NOT ELECTRIC — FLEX FUEL', line: 'No high-voltage system listed for this VIN.', hv: false, alt: false, guides: ['127', '128'] };
  if (has(f1, /diesel/i))
    return { kind: 'DIESEL', title: 'NOT ELECTRIC — DIESEL', line: 'No high-voltage system listed for this VIN.', hv: false, alt: false, guides: ['128'] };
  if (has(f1, /gasoline|^gas$/i))
    return { kind: 'GAS', title: 'NOT ELECTRIC — GASOLINE', line: 'No high-voltage system listed for this VIN.', hv: false, alt: false, guides: ['128'] };

  return {
    kind: 'UNKNOWN', title: 'POWER SOURCE NOT LISTED',
    line: fuels ? `VIN lists "${fuels}". Look for EV cues: charge port, no exhaust, EV badges.` : 'This VIN has no fuel type on file. Look for EV cues: charge port, no exhaust, EV badges.',
    hv: null, alt: false, guides: [],
  };
}

function fuelWord(f1?: string | null, f2?: string | null): string | null {
  const f = [f1, f2].find((x) => x && !/^electric/i.test(x));
  if (!f) return null;
  if (/diesel/i.test(f)) return 'diesel';
  if (/flex|e85|ethanol/i.test(f)) return 'flex-fuel';
  if (/gasoline/i.test(f)) return 'gas';
  return f.toLowerCase();
}

/** Always shown under the banner: the VIN is a starting point, not the answer. */
export const POWER_VERIFY = 'From the VIN data. Verify on scene — conversions (CNG, propane, EV swaps) and data gaps happen.';
