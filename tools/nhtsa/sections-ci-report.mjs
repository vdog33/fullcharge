// After `npm run sections:scan` in CI: a small results folder that can be committed (no secrets, no full image set).
//   out/ci/summary.txt     counts per method and per tab
//   out/ci/leftovers.txt   guides with no standard ISO headings (Gemini or by hand)
//   out/ci/sections.json   page numbers found per guide
//   out/ci/sample/...      200-dpi section images for a random sample of guides, for a spot check
// Usage: node sections-ci-report.mjs [sampleSize]
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const N = Number(process.argv[2] || 25);
const done = JSON.parse(readFileSync('out/sections.json', 'utf8'));
const failed = existsSync('out/sections-failed.txt') ? readFileSync('out/sections-failed.txt', 'utf8').trim().split('\n').filter(Boolean) : [];
const ORDER = ['stabilize', 'disable', 'cut', 'fire', 'water', 'battery', 'tow', 'identify'];

rmSync('out/ci', { recursive: true, force: true });
mkdirSync('out/ci/sample', { recursive: true });

const rows = Object.entries(done);
const withSecs = rows.filter(([, d]) => Object.keys(d.sections ?? {}).length);
const lines = [
  `Guides sorted: ${rows.length} (${rows.filter(([, d]) => d.method === 'headings').length} by ISO headings, ${rows.filter(([, d]) => d.method === 'gemini').length} by Gemini)`,
  `Left over (no standard headings, or failed): ${failed.length}`,
  ...ORDER.map((s) => `  ${s}: ${rows.filter(([, d]) => d.sections?.[s]).length}`),
  `Needs a look (CHECK: a section's bars and headings didn't line up, whole page shown): ${withSecs.filter(([, d]) => Object.values(d.sections).some((x) => x.ok?.includes(false))).length}`,
  `Guides with fewer than 4 tabs found: ${withSecs.filter(([, d]) => Object.keys(d.sections).length < 4).length}`,
];
writeFileSync('out/ci/summary.txt', lines.join('\n') + '\n');
writeFileSync('out/ci/leftovers.txt', failed.join('\n') + '\n');
writeFileSync('out/ci/sections.json', JSON.stringify(Object.fromEntries(rows.map(([k, d]) => [k, {
  label: d.label, method: d.method, total: d.total, pages: Object.fromEntries(Object.entries(d.sections ?? {}).map(([s, v]) => [s, v.pages])),
}])), null, 1));

// Random sample (fixed seed per run so the commit is reproducible from the log).
let seed = 20261202;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
// ALWAYS=regex: labels that are always in the sample (the owner's test vehicles), then a random fill up to N.
const ALWAYS = process.env.ALWAYS ? new RegExp(process.env.ALWAYS, 'i') : null;
const must = ALWAYS ? withSecs.filter(([, d]) => ALWAYS.test(d.label)) : [];
const pick = [...must, ...[...withSecs].filter((x) => !must.includes(x)).sort(() => rnd() - 0.5).slice(0, Math.max(0, N - must.length))];
const sample = [];
for (const [k, d] of pick) {
  const entry = { key: k, label: d.label, sections: {} };
  for (const s of ORDER) {
    const sec = d.sections[s];
    if (!sec) continue;
    entry.sections[s] = { pages: sec.pages, ok: sec.ok, whole: !!sec.whole, files: [] };
    for (const p of sec.sets['200'].pages) {
      const dest = `sample/${p.file.replace(/^img\//, '')}`;
      mkdirSync(`out/ci/${dest.split('/').slice(0, -1).join('/')}`, { recursive: true });
      cpSync(`out/${p.file}`, `out/ci/${dest}`);
      entry.sections[s].files.push(dest);
    }
  }
  sample.push(entry);
}
writeFileSync('out/ci/sample.json', JSON.stringify(sample, null, 1));
console.log(lines.join('\n'));
console.log(`Sample: ${sample.length} guides copied to out/ci/sample`);
