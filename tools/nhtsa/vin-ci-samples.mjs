// Sample VINs for the CI check: one per Test-20 vehicle (plus a few common cars), with a valid check digit.
// Only the first 11 characters matter for decoding; the serial is made up.
const T = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const val = (c) => (/\d/.test(c) ? Number(c) : T[c]);
function fix(v) { const s = [...v].reduce((a, c, i) => a + val(c) * W[i], 0) % 11; return v.slice(0, 8) + (s === 10 ? 'X' : String(s)) + v.slice(9); }
const P = [
  '7SAYGDEE0PF', '5YJ3E1EA0KF', '7G2CEHED0RA', 'KM8KRDAF0PU', '3GN7DNRP0RS', '1G1FY6S00L4', '3FMTK3SU0MM', '1FTVW1EL0NW',
  '5J8YD8H40RL', '1GYKPMRK0PZ', '7PDSGABA0PN', '7FCTGAAA0NN', 'JTJAAAAB0R2', 'KNDC3DLC0N5', 'KNDAEFS50R6', '1N4AZ1CP0JC',
  'JTDKAMFU0N3', 'JTDAAAAA0MA', 'WB523CF00NC', '1V2VMPE80MC', '1HGCM8263A0', '1FTFW1E50PF', '5UXCR6C00P9',
  // every-make coverage: common gas cars, pickups, heavy trucks, buses, motorcycles
  '4T1B11HK0KU', '1G1ZD5ST0JF', '2HGFC2F50JH', '1C6SRFFT0MN', '3GCUYDED0LG', '5NPE34AF0JH', '1N4BL4BV0KC', 'JN8AT2MV0JW',
  '1FUJGLDR0CL', '1XKYDP9X0NJ', '4UZAANDH0BC', '1HGBH41J0MN', '1HD1KHM10JB', 'JH2SC7700KK', '4V4NC9EH0DN', '1BAKGCPA0HF',
];
for (const p of P) console.log(fix((p + '123456').slice(0, 17)));
