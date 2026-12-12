import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/fullcharge-data.json' with { type: 'json' };
import { checkDigitOk, looksLikeVin, matchCatalog, modelYear, wmiMake } from '../src/lib/vin-core.ts';
import { ergFor } from '../src/lib/chem-guide.ts';
import { angleDiff, bearingDeg, circularMean, distanceM, metresPerPixel, offsetM, plumeHeading, scaleBar, toCompass, toScreen } from '../src/lib/geo.ts';

const cat = data.vehicles.map((v: { id: string; make: string }) => ({ id: v.id, make: v.make }));

test('VIN basics', () => {
  assert.ok(checkDigitOk('1HGCM82633A004352')); // canonical valid example
  assert.ok(!checkDigitOk('1HGCM82643A004352'));
  assert.ok(!looksLikeVin('1HGCM82633A00435O')); // O not allowed
  assert.equal(modelYear('1HGCM82633A004352', new Date('2026-11-21')), 2003);
  assert.equal(modelYear('7SAYGDEE0PF000000', new Date('2026-11-21')), 2023); // P = 2023
  assert.equal(wmiMake('5YJ3E1EA0KF000000'), 'Tesla');
});

test('catalog matching', () => {
  const m = (d: object) => matchCatalog(d as never, cat).map((x) => x.vehicleId);
  assert.deepEqual(m({ make: 'Tesla', model: 'Model Y' }), ['model-y']);
  assert.deepEqual(m({ make: 'Ford', model: 'F-150', electrification: 'BEV (Battery Electric Vehicle)' }), ['f150-lightning']);
  assert.deepEqual(m({ make: 'Jeep', model: 'Wrangler', electrification: 'PHEV (Plug-in Hybrid Electric Vehicle)' }), ['wrangler-4xe']);
  assert.deepEqual(m({ make: 'Chevrolet', model: 'Equinox EV' }), ['equinox-ev']);
  assert.deepEqual(m({ make: 'Mercedes-Benz', model: 'EQB' }), ['eqb']);
  assert.deepEqual(m({ make: 'Ford', model: 'Mustang Mach-E' }), ['mach-e']);
  // gas Wrangler / F-150 must NOT map to the EV page as a model match
  assert.ok(matchCatalog({ make: 'Jeep', model: 'Wrangler' }, cat).every((x) => x.strength === 'make-only'));
  assert.ok(matchCatalog({ make: 'Ford', model: 'F-150' }, cat).every((x) => x.strength === 'make-only'));
  assert.deepEqual(m({ make: 'Honda', model: 'Civic' }), []);
});

test('true-scale zone maths', () => {
  const p = { lat: 34.05, lng: -118.25 };
  // rings hold true ground size at any zoom: px * mpp == metres
  for (const z of [14, 16, 18, 20]) {
    const mpp = metresPerPixel(p.lat, z);
    assert.ok(Math.abs((25 / mpp) * mpp - 25) < 1e-9);
  }
  assert.ok(Math.abs(metresPerPixel(0, 0) - 156543.03392) < 1e-6);
  assert.ok(Math.abs(metresPerPixel(p.lat, 17) - 2 * metresPerPixel(p.lat, 18)) < 1e-9);
  const q = offsetM(p, 25, 0);
  assert.ok(Math.abs(distanceM(p, q) - 25) < 0.05);
  assert.ok(Math.abs(bearingDeg(p, q) - 90) < 0.1);
  const n = offsetM(p, 0, 100);
  const s = toScreen(p, n, 0.5);
  assert.ok(Math.abs(s.x) < 1e-6 && Math.abs(s.y + 200) < 0.01);
  assert.equal(plumeHeading('NW'), 135); // FROM NW -> plume SE
  assert.equal(scaleBar(1).m, 100);
});

import { matchGuess, modelMatches, parseYears, ptCompatible, searchGuides, type Guide } from '../src/lib/match-core.ts';

const SEED = data.vehicles.map((v: { id: string; make: string; model: string; years: string; type: string }) => ({ id: v.id, make: v.make, model: v.model, years: v.years, type: v.type }));
const G = (o: Partial<Guide>): Guide => ({ key: o.model + String(o.yearFrom), make: 'X', model: 'Y', years: '', yearFrom: null, yearTo: null, powertrain: '', docType: 'erg', sourceUrl: '', file: '', bytes: 1, ...o } as Guide);

test('open-world match: guess -> FULLCHARGE page', () => {
  assert.equal(matchGuess({ make: 'Tesla', model: 'Model Y', yearFrom: 2023, yearTo: 2023, powertrain: 'BEV' }, SEED, []).vehicleId, 'model-y');
  assert.equal(matchGuess({ make: 'Chevy', model: 'Equinox EV', powertrain: 'BEV' }, SEED, []).vehicleId, 'equinox-ev');
  assert.equal(matchGuess({ make: 'Ford', model: 'Mach-E', powertrain: 'BEV' }, SEED, []).vehicleId, 'mach-e');
  assert.equal(matchGuess({ make: 'Ford', model: 'F-150', powertrain: 'ICE' }, SEED, []).vehicleId, undefined); // gas F-150 ≠ Lightning
  assert.equal(matchGuess({ make: 'Jeep', model: 'Wrangler', powertrain: 'ICE' }, SEED, []).vehicleId, undefined);
  assert.equal(matchGuess({ make: 'Toyota', model: 'Prius Prime', powertrain: 'PHEV' }, SEED, []).vehicleId, 'prius-prime');
  assert.equal(matchGuess({ make: 'Honda', model: 'Civic', powertrain: 'ICE' }, SEED, []).vehicleId, undefined);
});

test('open-world match: guess -> NHTSA cut sheets', () => {
  const guides = [
    G({ make: 'Hyundai', model: 'IONIQ 6', years: '2023–2025', yearFrom: 2023, yearTo: 2025, powertrain: 'BEV' }),
    G({ make: 'Hyundai', model: 'IONIQ 5', years: '2022–present', yearFrom: 2022, yearTo: null, powertrain: 'BEV' }),
    G({ make: 'Toyota', model: 'Prius', years: '2023–present', yearFrom: 2023, powertrain: 'HEV' }),
    G({ make: 'Toyota', model: 'Prius', years: '2023–present', yearFrom: 2023, powertrain: 'PHEV' }),
    G({ make: 'Kia', model: 'Niro EV', years: '2019–2022', yearFrom: 2019, yearTo: 2022, powertrain: 'BEV' }),
  ];
  assert.deepEqual(matchGuess({ make: 'Hyundai', model: 'Ioniq 6', yearFrom: 2024 }, SEED, guides).guides.map((g) => g.model), ['IONIQ 6']);
  // wrong years: never nothing — the closest sheet, flagged so the crew checks it
  const wy = matchGuess({ make: 'Hyundai', model: 'Ioniq 6', yearFrom: 2018, yearTo: 2018 }, SEED, guides);
  assert.equal(wy.guides.length, 1); assert.equal(wy.yearsLoose, true);
  assert.deepEqual(matchGuess({ make: 'Toyota', model: 'Prius Prime', powertrain: 'PHEV' }, SEED, guides).guides.map((g) => g.powertrain), ['PHEV']);
  assert.equal(matchGuess({ make: 'Kia', model: 'Niro', powertrain: 'BEV' }, SEED, guides).guides.length, 1);
  assert.equal(searchGuides('ioniq', guides).length, 2);
  assert.equal(searchGuides('ioniq 6', guides).length, 1);
});

test('match helpers', () => {
  assert.ok(modelMatches('Model Y Long Range', 'Model Y'));
  assert.ok(!modelMatches('F-150', 'F-150 Lightning', 'ICE'));
  assert.ok(ptCompatible('BEV (Battery Electric Vehicle)', 'BEV'));
  assert.ok(!ptCompatible('PHEV', 'HEV'));
  assert.deepEqual(parseYears('2020–present'), { yearFrom: 2020, yearTo: null });
  assert.deepEqual(parseYears('2021-2024'), { yearFrom: 2021, yearTo: 2024 });
});

import { resolveLocal } from '../src/lib/match-core.ts';

test('updates never leave a gap', () => {
  const img = (k: string) => ({ '200': { bytes: 1, pages: [{ file: `img/${k}/200/p1.webp`, w: 1, h: 1, bytes: 1 }] }, '300': { bytes: 1, pages: [{ file: `img/${k}/300/p1.webp`, w: 1, h: 1, bytes: 1 }] } });
  const oldG = G({ key: 'mirai', make: 'Toyota', model: 'Mirai', docType: 'rescue_sheet', file: '', images: img('OLD') });
  const newG = { ...oldG, images: img('NEW') };
  const onDisk = new Set(['img/OLD/200/p1.webp']);
  const has = (f: string) => onDisk.has(f);
  assert.equal(resolveLocal(newG, [oldG], has, '200'), oldG);        // mid-update: old sheet still opens
  onDisk.add('img/NEW/200/p1.webp');
  assert.equal(resolveLocal(newG, [oldG], has, '200'), newG);        // new one lands: switches over
  assert.equal(resolveLocal(newG, [oldG], has, '300'), null);        // iPad set not downloaded
  assert.equal(resolveLocal(G({ key: 'x', file: 'pdfs/a.pdf' }), [], () => false, '200'), null);
});

import { plumePolygon, regionFor } from '../src/lib/geo.ts';

test('map plume + framing', () => {
  const p = { lat: 34.05, lng: -118.25 };
  const poly = plumePolygon(p, 135, 32, 100); // FROM NW -> plume heads SE, day 100 m ±32°
  assert.equal(poly.length, 18);
  for (const q of poly.slice(1)) assert.ok(Math.abs(distanceM(p, q) - 100) < 0.5); // arc is 100 m out
  const mid = poly[1 + 8]; // centre of the arc
  assert.ok(Math.abs(bearingDeg(p, mid) - 135) < 0.5);
  const r = regionFor(p, 500, 1);
  assert.ok(Math.abs(distanceM(p, { lat: p.lat + r.latitudeDelta / 2, lng: p.lng }) - 500) < 1);
});

import { bucketOf, bundleCount, groupForBundles, layout, planDownload } from '../src/lib/bundle-core.ts';

test('bundles: stable grouping + download plan', () => {
  const files = Array.from({ length: 1700 }, (_, i) => ({ file: `img/${i.toString(16).padStart(6, '0')}/200/p1.webp`, bytes: 200_000 }));
  const total = files.reduce((a, f) => a + f.bytes, 0); // 340 MB
  assert.equal(bundleCount(total), 10);
  const groups = groupForBundles(files);
  assert.equal(groups.reduce((a, g) => a + g.length, 0), 1700);              // nothing lost
  assert.ok(groups.every((g) => g.reduce((a, f) => a + f.bytes, 0) <= 44_000_000)); // under Supabase's 50 MB upload cap
  assert.equal(bucketOf(files[42].file, 8), bucketOf(files[42].file, 8));    // stable
  const ents = layout(groups[0]);
  assert.equal(ents[1].offset, ents[0].length);                              // back to back
  const bundles = groups.map((g, i) => ({ file: `bundles/b${i}.bin`, bytes: g.reduce((a, f) => a + f.bytes, 0), sha256: '', entries: layout(g) }));
  // first install: everything missing -> all bundles, no single files
  const p1 = planDownload(files, () => false, bundles);
  assert.equal(p1.bundles.length, groups.length); assert.equal(p1.files.length, 0);
  // small update: 3 files missing -> single files, no bundles
  const missing = new Set([files[1].file, files[500].file, files[900].file]);
  const p2 = planDownload(files, (f) => !missing.has(f), bundles);
  assert.equal(p2.bundles.length, 0); assert.equal(p2.files.length, 3);
  // no bundles published (older server) -> single files
  assert.equal(planDownload(files, () => false, undefined).files.length, 1700);
});

test('bundles never exceed the 50 MB upload cap, even with lumpy sizes', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const files = Array.from({ length: 900 }, (_, i) => ({ file: `pdfs/${i}.pdf`, bytes: Math.round(200_000 + rnd() ** 3 * 30_000_000) }));
  const groups = groupForBundles(files);
  assert.equal(groups.reduce((a, g) => a + g.length, 0), 900);
  assert.ok(groups.every((g) => g.reduce((a, f) => a + f.bytes, 0) <= 44_000_000 || g.length === 1));
});

import { extractVin } from '../src/lib/vin-core.ts';

test('VIN from barcode / photo text', () => {
  assert.deepEqual(extractVin('1HGCM82633A004352'), { vin: '1HGCM82633A004352', checked: true });
  assert.deepEqual(extractVin('I1HGCM82633A004352'), { vin: '1HGCM82633A004352', checked: true });   // Code 39 "I" prefix
  assert.deepEqual(extractVin('VIN: 1HGCM82633A004352  MFD 03/03'), { vin: '1HGCM82633A004352', checked: true });
  assert.deepEqual(extractVin('XX1HGCM82633A004352'), { vin: '1HGCM82633A004352', checked: true }); // stray chars
  assert.equal(extractVin('hello world'), null);
  assert.equal(extractVin('1HGCM82633A00435O')?.vin ?? null, null); // O is never in a VIN
});

import { brandOf, buildFamilies, chemistryOf, familyOf, matchBess, modelMatchesLabel } from '../src/lib/bess-core.ts';

test('BESS catalog: brands, chemistry, families, label matching', () => {
  assert.equal(brandOf('Tesla Inc.'), 'Tesla');
  assert.equal(brandOf('Enphase Energy, Inc.'), 'Enphase');
  assert.equal(brandOf('Energport Inc.'), 'Energport');
  assert.equal(chemistryOf('3.84 kW, 5.0 kWh, 240 Vac, lithium ion phosphate energy storage system'), 'LFP');
  assert.equal(chemistryOf('30 kW, 77 kWh, 480 Vac lithium iron phosphate energy storage system'), 'LFP');
  assert.equal(chemistryOf('10 kW, 13.5 kWh, 240 Vac split phase, Lithium-Ion Energy Storage System'), 'Li-ion');
  assert.equal(familyOf('1707000-XX-Y {10kW}', '10 kW, 13.5 kWh, Lithium-Ion Energy Storage System (Powerwall 3), where XX are numbers'), 'Powerwall 3');
  assert.equal(familyOf('IQBATTERY-5P-1P-NA {240V}', '3.84 kW, 5.0 kWh lithium ion phosphate'), 'IQBATTERY-5P-1P-NA');
  assert.ok(modelMatchesLabel('1707000-XX-Y {10kW}', 'P/N 1707000-25-K'));
  assert.ok(!modelMatchesLabel('1707000-XX-Y', 'P/N 1850000-25-K'));
  assert.ok(modelMatchesLabel('IQBATTERY-5P-1P-NA {240V}', 'IQBATTERY-5P-1P-NA'));
  assert.ok(!modelMatchesLabel('FLEX-10', 'FLE1-10')); // X inside a word is a letter, not a wildcard

  const rows = [
    { manufacturer: 'Tesla Inc.', model: '1707000-XX-Y {10kW}', description: '10 kW, 13.5 kWh, 240 Vac split phase, Lithium-Ion Energy Storage System (Powerwall 3), where XX are numbers and Y is a letter.', kwh: 13.5, kw: 10, vac: 240 },
    { manufacturer: 'Tesla Inc.', model: '1707000-XX-Y {7.6kW}', description: '7.6 kW, 13.5 kWh, 240 Vac split phase, Lithium-Ion Energy Storage System (Powerwall 3), where XX are numbers and Y is a letter.', kwh: 13.5, kw: 7.6, vac: 240 },
    { manufacturer: 'Tesla Inc.', model: '1748844-XX-Y {2hr}', description: '50 kW, 160.6 kWh, 480 Vac Lithium-Ion Energy Storage System (Megapack 2), where xx are numbers', kwh: 160.6, kw: 50, vac: 480 },
    { manufacturer: 'Enphase Energy, Inc.', model: 'IQBATTERY-5P-1P-NA {240V}', description: '3.84 kW, 5.0 kWh, 240 Vac, lithium ion phosphate energy storage system with PCS functionality.', kwh: 5, kw: 3.84, vac: 240 },
  ];
  const fams = buildFamilies(rows);
  const pw3 = fams.find((f) => f.family === 'Powerwall 3')!;
  assert.equal(pw3.models.length, 2); assert.equal(pw3.residential, true); assert.equal(pw3.curatedId, 'powerwall-3');
  assert.equal(fams.find((f) => f.family === 'Megapack 2')!.residential, false);
  assert.equal(fams.find((f) => f.brand === 'Enphase')!.chemistry, 'LFP');
  assert.equal(fams.find((f) => f.brand === 'Enphase')!.curatedId, 'enphase-5p');
  // label photo: model number wins
  assert.equal(matchBess({ brand: 'Tesla', modelNumbers: ['1707000-25-K'] }, fams)[0].family.family, 'Powerwall 3');
  // no readable label: brand + product name
  assert.equal(matchBess({ brand: 'Tesla', product: 'Powerwall 3' }, fams)[0].family.family, 'Powerwall 3');
  // brand only: residential families of that brand, no Megapack
  assert.deepEqual(matchBess({ brand: 'Tesla' }, fams).map((m) => m.family.family), ['Powerwall 3']);
});

test('BESS: PWRcell 2 never borrows the original PWRcell card', async () => {
  const { curatedFor } = await import('../src/lib/bess-core.ts');
  assert.equal(curatedFor('Generac', 'PWRcell 2 M4', ['APKE00028']), undefined);
  assert.equal(curatedFor('Generac', 'PWRcell M4 DCB', ['APKE00010']), 'generac-pwrcell');
});

test('BESS: company legal names fold into one brand', async () => {
  const { brandOf, familyOf, curatedFor } = await import('../src/lib/bess-core.ts');
  assert.equal(brandOf('PANASONIC CORPORATION OF NORTH AMERICA'), 'Panasonic');
  assert.equal(brandOf('FranklinWH Technologies Co., Ltd.'), 'FranklinWH');
  assert.equal(brandOf('LG Electronics Inc.'), 'LG');
  assert.equal(familyOf('aPower Syyy {240V, 10kW}', '10 kW, 15 kWh'), 'aPower S');
  assert.equal(familyOf('PWRcell x M4 EX', ''), 'PWRcell M4 EX');
  assert.equal(curatedFor('Panasonic', 'EVHB-I7-X10', ['EVHB-I7-X10']), undefined);
});

test('wind marking: compass points and averaging across north', () => {
  assert.equal(toCompass(0), 'N');
  assert.equal(toCompass(359), 'N');
  assert.equal(toCompass(312), 'NW');
  assert.equal(toCompass(-45), 'NW');
  assert.ok(angleDiff(circularMean([350, 10]), 0) < 0.001); // not 180
  assert.ok(Math.abs(circularMean([300, 320]) - 310) < 0.001);
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(angleDiff(90, 270), 180);
});

test('ERG guide by powertrain', () => {
  assert.deepEqual(ergFor('FCEV').guides, ['115', '147']);
  assert.equal(ergFor('FCEV').tone, 'danger');
  assert.deepEqual(ergFor('HEV').guides, ['171', '147']);
  assert.equal(ergFor('PHEV').tone, 'none'); // plug-ins are lithium-ion
  assert.equal(ergFor('BEV').tone, 'none');
  assert.equal(ergFor('').tone, 'none');
  assert.equal(ergFor(undefined).tone, 'none');
});

test('rescue pack covers vehicles with no rescue sheet (#17)', async () => {
  const { rescuePackGuides, photoKey } = await import('../src/lib/match-core.ts');
  const g = (make: string, model: string, docType: string, yearFrom: number | null = 2022, yearTo: number | null = 2024) =>
    ({ key: `${make}${model}${docType}${yearFrom}`, make, model, docType, yearFrom, yearTo });
  const all = [
    g('Tesla', 'Model Y', 'rescue_sheet'), g('Tesla', 'Model Y', 'erg'),
    g('Autocar', 'E-ACX', 'erg'),                                   // trucks: ERG only
    g('Ford', 'F-150 Lightning', 'rescue_sheet', 2022, 2023), g('Ford', 'F-150 Lightning', 'erg', 2025, null), // ERG for later years only
  ];
  const keys = rescuePackGuides(all).map((x) => `${x.make} ${x.docType} ${x.yearFrom}`);
  assert.deepEqual(keys, ['Tesla rescue_sheet 2022', 'Autocar erg 2022', 'Ford rescue_sheet 2022', 'Ford erg 2025']);
  assert.equal(photoKey({ make: 'Mercedes', model: 'EQB 300', years: '2022–present' }), 'mercedesbenz|eqb300|2022–present');
});

test('forgiving search', async () => {
  const { matchMakes, namedMake, looseMatch } = await import('../src/lib/match-core.ts');
  const makes = ['Tesla', 'Toyota', 'Chevrolet', 'Mercedes-Benz', 'Hyundai', 'Volkswagen', 'Ford', 'Land Rover'];
  assert.deepEqual(matchMakes('t', makes), ['Tesla', 'Toyota']);
  assert.deepEqual(matchMakes('te', makes), ['Tesla']);
  assert.equal(matchMakes('chevy', makes)[0], 'Chevrolet');
  assert.equal(matchMakes('hyundia', makes)[0], 'Hyundai');
  assert.equal(matchMakes('mercedez', makes)[0], 'Mercedes-Benz');
  assert.equal(matchMakes('rover', makes)[0], 'Land Rover');
  assert.equal(namedMake('vw', makes), 'Volkswagen');
  assert.equal(namedMake('Tesla', makes), 'Tesla');
  assert.ok(looseMatch('mach e', 'Ford Mustang Mach-E 2021'));
  assert.ok(looseMatch('f150 lightning', 'Ford F-150 Lightning 2022'));
  assert.ok(looseMatch('chevy bolt', 'Chevrolet Bolt EV 2017'));
  assert.ok(looseMatch('ioniq5', 'Hyundai Ioniq 5 2022'));
  assert.ok(looseMatch('modle y', 'Tesla Model Y'));
  assert.ok(!looseMatch('camry', 'Tesla Model Y'));
});

test('Mercedes division names + year fallback (EQE / EQS)', async () => {
  const { matchGuess } = await import('../src/lib/match-core.ts');
  const G = (model: string, y: number) => ({ key: model + y, make: 'Mercedes-Benz', model, years: String(y), yearFrom: y, yearTo: y, powertrain: 'BEV', docType: 'rescue_sheet', sourceUrl: '', file: '', bytes: 0 });
  const idx = [G('Cars EQE350 Sedan', 2026), G('Cars EQS450+', 2027), G('Vans EQS450 4MATIC Sedan', 2026)];
  const r = matchGuess({ make: 'Mercedes-Benz', model: 'EQE', yearFrom: 2023, yearTo: 2023, powertrain: 'BEV' }, [], idx as never);
  assert.equal(r.guides.length, 1);
  assert.equal(r.yearsLoose, true);
  const r2 = matchGuess({ make: 'Mercedes', model: 'EQS 450', yearFrom: 2026, yearTo: 2027, powertrain: 'BEV' }, [], idx as never);
  assert.ok(r2.guides.length >= 1);
  assert.ok(!r2.yearsLoose);
});

import { isTestMatch, TEST_VEHICLES } from '../src/data/test-vehicles.ts';
test('Test list matches the right cut sheets', () => {
  const t = (make: string, model: string) => TEST_VEHICLES.find((v) => v.make === make && v.model === model)!;
  assert.equal(TEST_VEHICLES.length, 20);
  assert.ok(isTestMatch(t('Chevrolet', 'Bolt'), { make: 'Chevrolet', model: 'Bolt EUV' }));
  assert.ok(isTestMatch(t('Kia', 'EV6'), { make: 'Kia', model: 'EV6 GT' }));
  assert.ok(!isTestMatch(t('Kia', 'EV6'), { make: 'Kia', model: 'EV9' }));
  assert.ok(!isTestMatch(t('BMW', 'iX'), { make: 'BMW', model: 'iX3' }));
  assert.ok(isTestMatch(t('BMW', 'iX'), { make: 'BMW', model: 'iX xDrive50' }));
  assert.ok(isTestMatch(t('Volkswagen', 'ID.4'), { make: 'Volkswagen', model: 'ID.4 AWD' }));
  assert.ok(isTestMatch(t('Ford', 'F-150 Lightning'), { make: 'Ford', model: 'F-150 LIGHTNING' }));
  assert.ok(!isTestMatch(t('Tesla', 'Model 3'), { make: 'Tesla', model: 'Model S' }));
});

import { confirmedFor, cropFor } from '../src/lib/callouts-core.ts';
test('Callouts: only checked sheets show; crops stay on the page and contain the box', () => {
  const box = { kind: 'cut_loop' as const, page: 0, x: 0.9, y: 0.05, w: 0.08, h: 0.05 };
  const f = { version: '1', sheets: { a: { guideKey: 'a', title: 'A', status: 'proposed' as const, boxes: [box] }, b: { guideKey: 'b', title: 'B', status: 'confirmed' as const, confirmedBy: 'Vince', boxes: [box] } } };
  assert.equal(confirmedFor(f, 'a'), null);
  assert.equal(confirmedFor(f, 'b')!.boxes.length, 1);
  const c = cropFor(box, 2550, 3300);
  assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1.0001 && c.y + c.h <= 1.0001);
  assert.ok(c.x <= box.x && c.x + c.w >= box.x + box.w && c.y <= box.y && c.y + c.h >= box.y + box.h);
});

import { decodeOffline, keyRegex, type VinDb } from '../src/lib/vin-offline-core.ts';
test('Offline VIN: patterns, year ranges, most specific wins, ties return both', () => {
  const db: VinDb = {
    version: 't', models: ['Tesla|Model 3', 'Tesla|Model Y', 'Tesla|Model S'], elec: ['BEV (Battery Electric Vehicle)'],
    wmi: { '5YJ': [[1, 2017, null], [2, 2012, 2016]], '7SA': [[3, 2020, null]] },
    schemas: { '1': [['3E1E', 0, -1], ['3***', 0, 0], ['[XY]E', 1, -1]], '2': [['S', 2, -1]], '3': [['Y', 1, 0], ['Y', 0, -1]] },
  };
  assert.ok(keyRegex('3*[A-C]').test('3XB12|P'));
  const a = decodeOffline(db, '5YJ3E1EA7PF000001', 2023)!;
  assert.deepEqual(a.models, ['Model 3']); assert.equal(a.electrification, 'BEV (Battery Electric Vehicle)');
  assert.deepEqual(decodeOffline(db, '5YJSA1E2XGF000001', 2016)!.models, ['Model S']);
  assert.deepEqual(decodeOffline(db, '5YJSA1E2XGF000001', 2023)!.models, []); // schema 2 ended 2016
  assert.deepEqual(decodeOffline(db, '7SAYGDEE1PF000001', 2023)!.models.sort(), ['Model 3', 'Model Y']); // tie → both, crew picks
  assert.equal(decodeOffline(db, 'WVWZZZ1KZ6W000001', 2006), null);
});

import { boxKm, countTiles, lat2y, lon2x, tilesIn } from '../src/lib/tiles-core.ts';
test('Map tiles: slippy-map maths and counts', () => {
  assert.equal(lon2x(0, 1), 1); assert.equal(lat2y(0, 1), 1); assert.equal(lon2x(-180, 4), 0);
  const b = { n: 33.25, s: 33.15, e: -117.25, w: -117.40 }; // Oceanside-ish, ~14 × 11 km
  const n = countTiles(b);
  assert.equal(n, [...tilesIn(b)].length);
  assert.ok(n > 300 && n < 2000, String(n));
  const k = boxKm(b); assert.ok(k.w > 13 && k.w < 15 && k.h > 10 && k.h < 12);
});

import { ringPolygon } from '../src/lib/geo.ts';
test('Zone rings: every point sits on the radius', () => {
  const c = { lat: 33.2, lng: -117.3 };
  const pts = ringPolygon(c, 100);
  assert.equal(pts.length, 72);
  for (const p of pts) {
    const dy = (p.lat - c.lat) * 111_320, dx = (p.lng - c.lng) * 111_320 * Math.cos((c.lat * Math.PI) / 180);
    assert.ok(Math.abs(Math.hypot(dx, dy) - 100) < 1.5);
  }
});

test('ERG: chemistry printed on the maker sheet beats the powertrain guess', () => {
  assert.deepEqual(ergFor('HEV', 'nimh').guides, ['171']);          // NiMH hybrid
  assert.deepEqual(ergFor('HEV', 'lithium-ion').guides, ['147']);   // lithium hybrid: no "check the label"
  assert.equal(ergFor('HEV', 'lithium-ion').tone, 'none');
  assert.deepEqual(ergFor('HEV').guides, ['171', '147']);           // unknown chemistry: unchanged
  assert.deepEqual(ergFor('FCEV', 'nimh').guides, ['115', '171']);  // older fuel-cell cars
  assert.deepEqual(ergFor('FCEV', 'lithium-ion').guides, ['115', '147']);
  assert.deepEqual(ergFor('BEV', 'sodium-ion').guides, ['147']);
  assert.deepEqual(ergFor('BEV', 'lithium-metal').guides, ['138']);
});

import { sectionFiles } from '../src/lib/match-core.ts';
test('ISO section images: every page of every section, per image set', () => {
  const img = (f: string) => ({ file: f, w: 10, h: 10, bytes: 1 });
  const g = { sections: {
    disable: { pages: [4, 5], images: { '200': { bytes: 2, pages: [img('d4'), img('d5')] }, '300': { bytes: 2, pages: [img('D4'), img('D5')] } } },
    fire: { pages: [9], images: { '200': { bytes: 1, pages: [img('f9')] }, '300': { bytes: 1, pages: [img('F9')] } } },
  } };
  assert.deepEqual(sectionFiles(g, '200').map((p) => p.file), ['d4', 'd5', 'f9']);
  assert.deepEqual(sectionFiles(g, '300').map((p) => p.file), ['D4', 'D5', 'F9']);
  assert.deepEqual(sectionFiles({}, '200'), []);
});

// ---- navigation helpers (Back lands where people expect) ----
import { popTo, setPendingVin, takePendingVin } from '../src/lib/nav.ts';

test('popTo goes back to an open Command instead of stacking another', () => {
  const sent: unknown[] = [];
  const nav = { getState: () => ({ index: 3, routes: [{ name: 'index' }, { name: 'command' }, { name: 'search' }, { name: 'vehicle/[id]' }] }), dispatch: (a: never) => { sent.push(a); } };
  assert.equal(popTo(nav, 'command'), true);
  assert.deepEqual(sent, [{ type: 'POP', payload: { count: 2 } }]);
});

test('popTo does nothing when the screen is not open', () => {
  const sent: unknown[] = [];
  const nav = { getState: () => ({ index: 1, routes: [{ name: 'index' }, { name: 'search' }] }), dispatch: (a: never) => { sent.push(a); } };
  assert.equal(popTo(nav, 'command'), false);
  assert.equal(sent.length, 0);
});

test('popTo on the screen itself does not pop', () => {
  const sent: unknown[] = [];
  const nav = { getState: () => ({ index: 1, routes: [{ name: 'index' }, { name: 'command' }] }), dispatch: (a: never) => { sent.push(a); } };
  assert.equal(popTo(nav, 'command'), true);
  assert.equal(sent.length, 0);
});

test('a scanned VIN is handed back to Search exactly once', () => {
  setPendingVin('5YJ3E1EA7KF317000');
  assert.equal(takePendingVin(), '5YJ3E1EA7KF317000');
  assert.equal(takePendingVin(), null);
});

// ---- power source from the VIN: EV / hybrid / alt fuel / plainly not electric ----
import { powerFromVin } from '../src/lib/power-core.ts';
test('VIN power source: EVs, hybrids and alt fuels get the right ERG guide', () => {
  assert.deepEqual(powerFromVin({ electrification: 'BEV (Battery Electric Vehicle)', fuelPrimary: 'Electric' }).guides, ['147']);
  assert.equal(powerFromVin({ electrification: 'PHEV (Plug-in Hybrid Electric Vehicle)', fuelPrimary: 'Gasoline', fuelSecondary: 'Electric' }).kind, 'PHEV');
  assert.deepEqual(powerFromVin({ electrification: 'Strong HEV (Hybrid Electric Vehicle)', fuelPrimary: 'Gasoline' }).guides, ['147', '171']);
  assert.equal(powerFromVin({ electrification: 'Mild HEV (Hybrid Electric Vehicle)', fuelPrimary: 'Gasoline' }).hv, false);
  const fc = powerFromVin({ electrification: 'FCEV (Fuel Cell Electric Vehicle)', fuelPrimary: 'Hydrogen' });
  assert.equal(fc.kind, 'FCEV'); assert.deepEqual(fc.guides, ['115', '147']);
  assert.equal(powerFromVin({ fuelPrimary: 'Compressed Natural Gas (CNG)' }).kind, 'CNG');
  assert.equal(powerFromVin({ fuelPrimary: 'Liquefied Petroleum Gas (propane or LPG)' }).kind, 'LPG');
  assert.equal(powerFromVin({ fuelPrimary: 'Liquefied Natural Gas (LNG)' }).kind, 'LNG');
  assert.deepEqual(powerFromVin({ fuelPrimary: 'Gasoline', fuelSecondary: 'Compressed Natural Gas (CNG)' }).guides, ['115']); // bi-fuel
});

test('VIN power source: "not electric" only when a fuel is actually listed', () => {
  const gas = powerFromVin({ fuelPrimary: 'Gasoline' });
  assert.equal(gas.kind, 'GAS'); assert.equal(gas.hv, false); assert.match(gas.title, /NOT ELECTRIC/);
  assert.equal(powerFromVin({ fuelPrimary: 'Diesel' }).kind, 'DIESEL');
  assert.equal(powerFromVin({ fuelPrimary: 'Flexible Fuel Vehicle (FFV)' }).kind, 'FLEX');
  const unknown = powerFromVin({});
  assert.equal(unknown.kind, 'UNKNOWN'); assert.equal(unknown.hv, null); assert.doesNotMatch(unknown.title, /NOT ELECTRIC/);
  assert.equal(powerFromVin({ fuelPrimary: 'Gasoline', fuelSecondary: 'Electric' }).kind, 'HEV'); // electric listed = never "not EV"
});

test('Offline VIN: fuel type comes through, and old files without fuel still work', () => {
  const db: VinDb = { version: 't', models: ['Ford|F-150', 'Ford|F-150 Lightning'], elec: ['BEV (Battery Electric Vehicle)'], fuel: ['Gasoline', 'Electric'],
    wmi: { '1FT': [[1, 2015, null]] },
    schemas: { '1': [['FW1E*|*', 0, -1], ['FW1E*|*', -1, -1, 0, 1], ['VW1E*|*', 1, -1], ['VW1E*|*', -1, 0], ['VW1E*|*', -1, -1, 1, 1]] } };
  const gas = decodeOffline(db, '1FTFW1E50PF123456', 2023)!;
  assert.equal(gas.fuelPrimary, 'Gasoline'); assert.equal(powerFromVin(gas).kind, 'GAS');
  const ev = decodeOffline(db, '1FTVW1EL0NW123456', 2022)!;
  assert.equal(powerFromVin(ev).kind, 'BEV');
  const old: VinDb = { ...db, fuel: undefined, schemas: { '1': [['FW1E*|*', 0, -1]] } };
  assert.equal(decodeOffline(old, '1FTFW1E50PF123456', 2023)!.fuelPrimary, undefined);
});

// ---- Preplans ----
import { checkPreplan, matchPreplan, nearbyPreplans, preplanIdFromRef, preplanRef, sortSpots, spotKind, telHref } from '../src/lib/preplans-core.ts';

test('preplan phone links', () => {
  assert.equal(telHref('(760) 555-0100'), 'tel:7605550100');
  assert.equal(telHref('+1 760.555.0100'), 'tel:+17605550100');
  assert.equal(telHref('760-555-0100 x12'), 'tel:7605550100,12');
  assert.equal(telHref('760 555 0100 ext. 4'), 'tel:7605550100,4');
  assert.equal(telHref('call the gate'), null);
  assert.equal(telHref('12'), null);
});

test('preplan checks before save', () => {
  const ok = { name: 'SDG&E Melrose', lat: 33.2, lng: -117.24, notes: '', spots: [], contacts: [{ label: 'Control room 24/7', phone: '760-555-0100' }] };
  assert.deepEqual(checkPreplan(ok), []);
  assert.ok(checkPreplan({ ...ok, name: ' ' }).some((m) => m.includes('name')));
  assert.ok(checkPreplan({ ...ok, lat: 0, lng: 0 }).some((m) => m.includes('map')));
  assert.ok(checkPreplan({ ...ok, contacts: [{ label: 'Gate', phone: 'nope' }] }).some((m) => m.includes('phone')));
  assert.ok(checkPreplan({ ...ok, spots: [{ id: 'a', kind: 'knox', label: '', lat: 33.2, lng: -117.24 }] }).some((m) => m.includes('label')));
});

test('preplans near a scene: approved only, closest first, spots count', () => {
  const at = { lat: 33.2, lng: -117.24 };
  const far = offsetM(at, 2000, 0);
  const list = [
    { id: 'a', status: 'approved' as const, lat: offsetM(at, 250, 0).lat, lng: offsetM(at, 250, 0).lng, spots: [] },
    { id: 'b', status: 'approved' as const, lat: offsetM(at, 100, 0).lat, lng: offsetM(at, 100, 0).lng, spots: [] },
    { id: 'c', status: 'draft' as const, lat: at.lat, lng: at.lng, spots: [] },
    // site pin is far, but its EV-charger shut-off is right here
    { id: 'd', status: 'approved' as const, lat: far.lat, lng: far.lng, spots: [{ id: 's', kind: 'charger_shutoff' as const, label: 'EPO', lat: at.lat, lng: at.lng }] },
  ];
  assert.deepEqual(nearbyPreplans(list, at).map((p) => p.id), ['d', 'b', 'a']);
  assert.deepEqual(nearbyPreplans(list, at, 150).map((p) => p.id), ['d', 'b']);
});

test('preplan refs, search, spot order', () => {
  assert.equal(preplanIdFromRef(preplanRef('abc')), 'abc');
  assert.equal(preplanIdFromRef('vehicle:model-y'), null);
  assert.equal(preplanIdFromRef(null), null);
  assert.ok(matchPreplan({ name: 'SDG&E Melrose', address: 'Melrose Dr, Vista' }, 'melrose vista'));
  assert.ok(!matchPreplan({ name: 'SDG&E Melrose', address: '' }, 'oceanside'));
  assert.equal(spotKind('nope').key, 'other');
  const s = sortSpots([{ id: '1', kind: 'knox', label: 'Knox', lat: 0, lng: 0 }, { id: '2', kind: 'elec_shutoff', label: 'Main', lat: 0, lng: 0 }]);
  assert.equal(s[0].kind, 'elec_shutoff');
});

import { prefetchPlan, sizeLabel, staleMedia } from '../src/lib/preplans-core.ts';
test('preplan files kept on the iPad: own department everything, zone departments photos, drafts nothing', () => {
  const mk = (id: string, dept: string, status: 'approved' | 'draft', bytes: number[]) => ({
    id, department_id: dept, kind: 'charging' as const, name: id, address: '', lat: 33.2, lng: -117.2, notes: '', contacts: [], status, updated_at: '',
    docs: [{ path: `${id}/plan.pdf`, bytes: 5_000_000 }],
    spots: bytes.map((b, i) => ({ id: `${i}`, kind: 'elec_shutoff' as const, label: 'x', lat: 33.2, lng: -117.2, photo: { path: `${id}/${i}.jpg`, bytes: b } })),
  });
  const list = [mk('vista', 'VISTA', 'approved', [200_000]), mk('ocean', 'OCEAN', 'approved', [150_000]), mk('draft', 'VISTA', 'draft', [200_000])];
  const plan = prefetchPlan(list, ['VISTA'], new Set());
  assert.deepEqual(plan.get.map((m) => m.path), ['vista/0.jpg', 'vista/plan.pdf', 'ocean/0.jpg']); // own dept first; other dept: photos only
  assert.equal(plan.keepBytes, 5_350_000);
  assert.deepEqual(prefetchPlan(list, ['VISTA'], new Set(['vista/0.jpg'])).get.map((m) => m.path), ['vista/plan.pdf', 'ocean/0.jpg']);
  const tight = prefetchPlan(list, ['VISTA'], new Set(), 400_000);                  // budget: own photo + other photo fit, PDF skipped
  assert.deepEqual(tight.get.map((m) => m.path), ['vista/0.jpg', 'ocean/0.jpg']);
  assert.equal(tight.skipped, 1);
  // ocean/plan.pdf was opened once: kept while the preplan exists; gone preplans and draft photos are cleaned up
  assert.deepEqual(staleMedia(['vista/0.jpg', 'ocean/plan.pdf', 'gone/1.jpg', 'draft/0.jpg', 'scene/a.pdf'], list, ['VISTA'], ['scene/a.pdf']), ['gone/1.jpg', 'draft/0.jpg']);
  assert.equal(sizeLabel(180_000), '176 KB');
  assert.equal(sizeLabel(3_400_000), '3.2 MB');
});

import * as webKinds from '../admin-web/kinds.js';
import { PREPLAN_KINDS as APP_PREPLAN_KINDS, SPOT_KINDS as APP_SPOT_KINDS, PHOTO_MAX_W, PHOTO_QUALITY, PDF_MAX_BYTES } from '../src/lib/preplans-core.ts';
test('computer admin uses the same preplan lists and photo/PDF limits as the app', () => {
  assert.deepEqual(webKinds.SPOT_KINDS, APP_SPOT_KINDS);
  assert.deepEqual(webKinds.PREPLAN_KINDS, APP_PREPLAN_KINDS);
  assert.equal(webKinds.PHOTO_MAX_W, PHOTO_MAX_W);
  assert.equal(webKinds.PHOTO_QUALITY, PHOTO_QUALITY);
  assert.equal(webKinds.PDF_MAX_BYTES, PDF_MAX_BYTES);
});

import { byDistance, distLabel, markLevel, markLevelForZoom } from '../src/lib/preplans-core.ts';
test('preplan marks shrink as you zoom out: words → dots → one P per site', () => {
  assert.equal(markLevel(0.003), 'full');
  assert.equal(markLevel(0.02), 'dots');
  assert.equal(markLevel(0.2), 'site');
  assert.equal(markLevelForZoom(18), 'full');
  assert.equal(markLevelForZoom(15), 'dots');
  assert.equal(markLevelForZoom(11), 'site');
});
test('preplan pick list: closest first, distance labels', () => {
  const at = { lat: 33.2, lng: -117.24 };
  const far = { ...offsetM(at, 3000, 0), spots: [] }, near = { ...offsetM(at, 200, 0), spots: [] };
  assert.deepEqual(byDistance([far, near], at).map((p) => Math.round(p.distM!)), [200, 3000]);
  assert.equal(byDistance([far], null)[0].distM, null);
  assert.equal(distLabel(100), '330 ft');
  assert.equal(distLabel(3000), '1.9 mi');
  assert.equal(distLabel(40000), '25 mi');
});

test('computer admin sizes preplan pins by zoom the same way as the app', async () => {
  const { markLevelForZoom: web } = await import('../admin-web/kinds.js');
  for (const z of [10, 13, 14, 16, 17, 20]) assert.equal(web(z), markLevelForZoom(z), `zoom ${z}`);
});

test('every ERG guide the app can send crews to is built into the app (works on a new device with no signal)', async () => {
  const { ERG_PDF_B64 } = await import('../src/data/erg-pdfs-b64.ts');
  // Every guide ergFor can pick, plus the others listed in src/lib/erg-pdfs.ts.
  const picked = new Set(['147', '138', '171', '154', '115', '128', '127', '125']);
  for (const p of [ergFor('BEV'), ergFor('FCEV'), ergFor('HEV'), ergFor('HEV', 'nimh'), ergFor('FCEV', 'nimh'), ergFor('BEV', 'lithium-metal')])
    for (const g of p.guides) picked.add(g);
  for (const g of picked) {
    assert.ok(ERG_PDF_B64[g], `Guide ${g} is not built into the app — run scripts/fetch-erg-pdfs.mjs (GitHub: "ERG guides into the app")`);
    assert.equal(Buffer.from(ERG_PDF_B64[g].slice(0, 8), 'base64').subarray(0, 4).toString(), '%PDF', `Guide ${g} is not a PDF`);
  }
});

test('preplan map tags: only where there is room — crowded spots become dots (no pile of tags)', async () => {
  const { labelSpots } = await import('../src/lib/preplans-core.ts');
  const s = (id: string, lat: number, lng: number) => ({ id, lat, lng });
  // Three spots ~5 m apart. Zoomed out (block level, ~650 px per 0.01°): only the first gets a tag.
  const crowd = [s('elec', 33.2000, -117.2400), s('epo', 33.20004, -117.24003), s('gas', 33.20002, -117.24005)];
  assert.deepEqual([...labelSpots(crowd, 65_000)], ['elec']);
  // Zoomed right in (~30 px per metre): all three have room.
  assert.equal(labelSpots(crowd, 3_300_000).size, 3);
  // The spot you tapped always keeps its tag, and pushes the others out.
  assert.deepEqual([...labelSpots(crowd, 65_000, { always: 'gas' })], ['gas']);
  // Far apart spots all keep tags; bad input → none.
  assert.equal(labelSpots([s('a', 33.2, -117.24), s('b', 33.21, -117.24)], 65_000).size, 2);
  assert.equal(labelSpots(crowd, 0).size, 0);
});

test('preplan quick view: shut-offs, hazards, access, water, in that order; liaison first; every kind has a symbol', async () => {
  const { quickGroups, sortContacts, SPOT_KINDS, closeUp } = await import('../src/lib/preplans-core.ts');
  const s = (id: string, kind: string) => ({ id, kind, label: id, lat: 33.2, lng: -117.2 }) as never;
  const g = quickGroups([s('hyd', 'hydrant'), s('knox', 'knox'), s('epo', 'charger_shutoff'), s('batt', 'battery'), s('e', 'elec_shutoff')]);
  assert.deepEqual(g.map((x) => x.key), ['shutoff', 'hazard', 'access', 'water']);
  assert.deepEqual(g[0].spots.map((x: { id: string }) => x.id), ['e', 'epo']);
  assert.deepEqual(quickGroups([]), []);
  assert.deepEqual(sortContacts([{ label: 'Security', phone: '1' }, { label: 'Ops', phone: '2', role: 'liaison' }]).map((c) => c.label), ['Ops', 'Security']);
  for (const k of SPOT_KINDS) { assert.ok(k.sym && k.sym.length <= 4, `${k.key} symbol`); assert.ok(k.group, `${k.key} group`); }
  assert.ok(closeUp(0.001) && !closeUp(0.004) && !closeUp(0));
});

test('preplan site details: NFPA group order, blanks and unknown keys left out', async () => {
  const { detailRows, DETAIL_GROUPS } = await import('../src/lib/preplans-core.ts');
  const rows = detailRows({ bess_kwh: '2000', construction: 'Type II', occupancy: '  ', nope: 'x' } as never);
  assert.deepEqual(rows.map((r) => r.key), ['construction', 'bess_kwh']);
  assert.deepEqual(detailRows(null), []);
  assert.deepEqual(DETAIL_GROUPS.map((g) => g.key), ['site', 'occupants', 'water', 'hazards', 'bess']);
});

test('day / night from the sun at the scene (offline)', async () => {
  const { isNightAt, sunElevationDeg, flipNight } = await import('../src/lib/sun-core.ts');
  const vista = { lat: 33.2, lng: -117.24 }; // Vista, CA — sunset 12 Dec ≈ 4:43 pm PST, 1 Jul ≈ 8:01 pm PDT
  const at = (iso: string) => isNightAt(vista.lat, vista.lng, new Date(iso));
  assert.equal(at('2026-12-12T12:00:00-08:00'), false); // noon
  assert.equal(at('2026-12-12T16:30:00-08:00'), false); // just before sunset
  assert.equal(at('2026-12-12T17:00:00-08:00'), true);  // just after sunset
  assert.equal(at('2026-12-12T23:00:00-08:00'), true);
  assert.equal(at('2026-12-13T06:30:00-08:00'), true);  // before sunrise (≈6:44 am)
  assert.equal(at('2026-12-13T07:15:00-08:00'), false);
  assert.equal(at('2026-07-01T19:45:00-07:00'), false); // summer evening, still light
  assert.equal(at('2026-07-01T20:20:00-07:00'), true);
  // noon sun height in Vista on the winter solstice ≈ 90 − 33.2 − 23.44 ≈ 33.4°
  assert.ok(Math.abs(sunElevationDeg(vista.lat, vista.lng, new Date('2026-12-21T11:50:00-08:00')) - 33.4) < 1);
  // Flipping to what the sun says goes back to Auto; flipping against it is by hand.
  assert.deepEqual(flipNight(true, false), { night: true, source: 'manual' });
  assert.deepEqual(flipNight(false, false), { night: false, source: 'auto' });
  assert.deepEqual(flipNight(true, null), { night: true, source: 'manual' }); // no location yet
});
