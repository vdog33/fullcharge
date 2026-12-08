// Accessibility guards (WCAG 2.2 AA, from the UX audit F1–F12). Run: npm test
//  1. Colour contrast of the theme pairs the app actually uses.
//  2. No text below the 15 pt floor — including text that auto-shrinks to fit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { C } from '../src/theme.ts';
import { SPOT_KINDS } from '../src/lib/preplans-core.ts';

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
export const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TEXT = 4.5;     // WCAG 1.4.3 normal text
const NON_TEXT = 3;   // WCAG 1.4.11 control edges, focus / selection indicators, map marks

const pairs: [string, string, string, number][] = [
  ['body text on page', C.text, C.bg, TEXT],
  ['body text on card', C.text, C.surface, TEXT],
  ['body text on pressed / raised', C.text, C.surface2, TEXT],
  ['muted text on page', C.muted, C.bg, TEXT],
  ['muted text on card', C.muted, C.surface, TEXT],
  ['muted text on raised button', C.muted, C.surface2, TEXT],
  ['red text on page', C.redText, C.bg, TEXT],
  ['red text on card', C.redText, C.surface, TEXT],
  ['white on red (primary) button', C.text, C.red, TEXT],
  ['black on yellow (secondary button / hint)', C.hazmatText, C.hazmat, TEXT],
  ['black on selected chip / tab (white)', C.hazmatText, '#FFFFFF', TEXT],
  ['yellow text on page', C.hazmat, C.bg, TEXT],
  ['yellow text on warning banner', C.hazmat, C.warnBg, TEXT],
  ['white text on warning banner', C.text, C.warnBg, TEXT],
  ['green status text on card', C.green, C.surface, TEXT],
  ['green "YOU" label on map label box', C.you, '#000000', TEXT],
  ['control edge on page', C.line, C.bg, NON_TEXT],
  ['control edge on card', C.line, C.surface, NON_TEXT],
  ['focus ring on page', C.focus, C.bg, NON_TEXT],
  ['selected chip fill vs page', '#FFFFFF', C.bg, NON_TEXT],
  ['primary fill vs page', C.red, C.bg, NON_TEXT],
];
// Preplan map pins: coloured words on a black tag.
for (const k of SPOT_KINDS) pairs.push([`preplan pin "${k.short}" on black`, k.color, '#000000', TEXT]);

for (const [name, fg, bg, min] of pairs) {
  test(`contrast: ${name} ≥ ${min}:1`, () => {
    const r = ratio(fg, bg);
    assert.ok(r >= min, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}:1`);
  });
}

// ---- 15 pt text floor (CLAUDE.md → Layout) ----
const FLOOR = 15;
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx$/.test(n) && !/\.stories\.tsx$/.test(n) ? [p] : [];
  });
}
const SRC = [...files('app'), ...files('src')];

test('text: no font size below the 15 pt floor', () => {
  const bad: string[] = [];
  for (const f of SRC) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/fontSize:\s*([^,}\]]+)/g)) {
        // every number in the expression (e.g. `compact ? 11 : 12`) must be ≥ 15
        for (const n of m[1].match(/\b\d+(\.\d+)?\b/g) ?? []) if (Number(n) < FLOOR) bad.push(`${f}:${i + 1}  fontSize ${m[1].trim()}`);
      }
    });
  }
  assert.deepEqual(bad, [], `Text below ${FLOOR} pt:\n${bad.join('\n')}`);
});

test('text: auto-shrinking text never goes below the 15 pt floor', () => {
  const bad: string[] = [];
  for (const f of SRC) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('adjustsFontSizeToFit')) return;
      // the <Text> props and its style sit on this line, or the props here and the style on the next one
      const win = /fontSize:/.test(line) ? line : `${line} ${lines[i + 1] ?? ''}`;
      const scale = Number(win.match(/minimumFontScale=\{([\d.]+)\}/)?.[1] ?? 0); // RN default: can shrink to nothing
      const sizes = [...win.matchAll(/fontSize:\s*([^,}\]]+)/g)].flatMap((m) => (m[1].match(/\b\d+(\.\d+)?\b/g) ?? []).map(Number));
      if (!sizes.length) return; // size comes from a shared style — covered by the floor test
      const smallest = Math.min(...sizes) * scale;
      if (smallest < FLOOR - 0.01) bad.push(`${f}:${i + 1}  can shrink to ${smallest.toFixed(1)} pt (minimumFontScale ${scale || 'not set'})`);
    });
  }
  assert.deepEqual(bad, [], `Auto-shrinking text below ${FLOOR} pt:\n${bad.join('\n')}`);
});
