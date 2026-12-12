// Publish the APPROVED rescue-sheet section crops (sheet-crops.yml → owner approves) — and nothing else.
// Reads the list already on Supabase, sets `sections` only on rescue sheets that have an approval entry, uploads
// those crops, then the list. Photos, contacts, battery, cut sheets from full guides etc. are left exactly as they are.
//   needs: out/sections.json + out/img/sec-* (the sheet-crops-review artifact), and an approvals file
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node --experimental-strip-types publish-sheet-sections.mjs <approvals.json>
// Approvals file = what the review page's "Save approvals" downloads: { "<guide key>": { "<section>": [page, …] } }.
import { existsSync, readFileSync } from 'node:fs';
import { PUBLIC_BASE } from './guides-source.mjs';

const URL_ = (process.env.SUPABASE_URL ?? '').trim().replace(/\/(rest|storage|auth|functions)\/v1\/?.*$/, '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APPROVED = process.argv[2];
if (!URL_ || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.'); process.exit(1); }
if (!APPROVED || !existsSync(APPROVED)) { console.error('Give the approvals file (from the review page): node publish-sheet-sections.mjs <approvals.json>'); process.exit(1); }
const H = KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` };

const secs = JSON.parse(readFileSync('out/sections.json', 'utf8'));
const ok = JSON.parse(readFileSync(APPROVED, 'utf8'));
const r = await fetch(`${PUBLIC_BASE}/manifest.json?t=${Date.now()}`);
if (!r.ok) throw new Error(`Couldn't read the published list: HTTP ${r.status}`);
const m = await r.json();

const uploads = new Map();
let nSheets = 0, nTabs = 0, nStale = 0;
for (const g of m.guides) {
  if (g.docType !== 'rescue_sheet' || g.fromErg) continue;
  const d = secs[g.key], keep = ok[g.key];
  if (!keep) continue; // not reviewed: leave whatever is there
  if (!d?.sections || d.doc !== 'sheet' || d.src !== g.sha256) { nStale++; continue; } // sheet changed since the scan
  const out = {};
  for (const [s, sec] of Object.entries(d.sections)) {
    const idx = sec.pages.map((p, i) => ((keep[s] ?? []).includes(p) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const images = {};
    for (const dpi of ['200', '300']) {
      const pages = idx.map((i) => sec.sets[dpi].pages[i]);
      images[dpi] = { bytes: pages.reduce((a, x) => a + x.bytes, 0), pages };
      pages.forEach((x) => uploads.set(x.file, `out/${x.file}`));
    }
    out[s] = { pages: idx.map((i) => sec.pages[i]), images };
    nTabs++;
  }
  if (Object.keys(out).length) { g.sections = out; nSheets++; } else delete g.sections;
}
console.log(`Sections on ${nSheets} rescue sheets (${nTabs} tabs). ${nStale} skipped: the sheet changed since the scan. ${uploads.size} images to upload.`);

async function upload(path, body, type, upsert) {
  for (let i = 1; ; i++) {
    const res = await fetch(`${URL_}/storage/v1/object/packs/nhtsa/${path}`, {
      method: 'POST', headers: { ...H, 'Content-Type': type, 'x-upsert': upsert ? 'true' : 'false', 'cache-control': upsert ? 'max-age=60' : 'max-age=31536000' }, body,
    });
    if (res.ok || res.status === 409) return;
    const t = await res.text();
    if (/Duplicate|already exists/i.test(t)) return;
    if (i >= 5) throw new Error(`${path}: ${res.status} ${t}`);
    await new Promise((s) => setTimeout(s, 1000 * 2 ** i));
  }
}
let n = 0;
for (const [path, local] of uploads) {
  if (!existsSync(local)) throw new Error(`missing crop ${local} — use the artifact from the same scan run`);
  await upload(path, readFileSync(local), 'image/webp', false);
  if (++n % 100 === 0) console.log(`${n}/${uploads.size}`);
}
const now = new Date();
m.version = now.toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})(\d{4})$/, '$1-$2');
m.generatedAt = now.toISOString();
await upload('manifest.json', JSON.stringify(m), 'application/json', true); // last: phones see it once the crops are there
console.log(`Published list ${m.version}. Phones: Downloads → Update.`);
