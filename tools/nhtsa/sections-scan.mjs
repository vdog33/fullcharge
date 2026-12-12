// ISO 17840-3 sections of every full emergency response guide → the app's standard tabs, in on-scene order:
//   Stabilize · Disable · Cut · Fire · Water · Contacts · Battery · Tow   (+ Identification feeds "Is this the right car?")
//
// ISO 17840-3 gives every guide the same headings (Identification, Immobilisation / stabilisation / lifting,
// Disable direct hazards, Access to occupants, Stored energy, In case of fire, In case of submersion, Towing…).
// 1) Guides that print those headings: found by their words — fast, no AI.
// 2) Older / non-standard / scanned guides: Gemini sorts each page into a section.
// The key page(s) of each section become images (offline, in the rescue-sheet pack). You approve every page.
//
//   $env:GEMINI_API_KEY = "..."      (only used for guides without the standard headings)
//   npm run sections:scan            -> out/sections.json + out/img/sec-*/ + out/sections-review.html
//   click any wrong page to drop it, Save approvals, move sections-approved.json into out\
//   npm run publish:extras           (or npm run publish on the PC with the scraped out\ folder)
//
//   npm run sections:scan -- tesla   → one make only (quick test)
//   npm run sections:free -- --sheets → RESCUE SHEETS (what the tabs show). Same review page + approvals file.
//   npm run sections:free            → ISO headings only, no Gemini, costs nothing. Leftovers: out/sections-failed.txt
//                                      then set GEMINI_API_KEY and npm run sections:scan to sort just the leftovers
// Safe to re-run: guides already done are skipped; approvals are kept.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { loadGuides, PUBLIC_BASE } from './guides-source.mjs';
import { geminiJSON, QuotaError } from './gemini.mjs';

// --free: ISO headings only, never Gemini. Guides without the standard headings go to out/sections-failed.txt
// (re-run later without --free and with GEMINI_API_KEY set to sort just those).
const FREE = process.argv.includes('--free');
// --redo: re-sort the matching guides even if already done (after a heading fix). Their old approvals are set aside
// (out\\sections-approved.backup.json) so the review page shows them fresh.
const REDO = process.argv.includes('--redo');
// --sheets: sort the RESCUE SHEETS (ISO 17840-1/-2) instead of the full guides. Each tab gets just its own section of the
// sheet, cropped from its coloured heading bar down to the next bar (whole page + CHECK flag when the bars don't line up).
// Cut = section 4 "Access to the occupants" on newer sheets; the drawing (page 1) on older one-drawing sheets; + the legend.
const SHEETS = process.argv.includes('--sheets');
const KEY = FREE ? '' : process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const ONLY = process.argv.slice(2).filter((a) => !a.startsWith('--')).join(' ').toLowerCase();

function findGhostscript() {
  if (process.env.GS) return process.env.GS;
  if (process.platform === 'win32') {
    for (const root of ['C:\\Program Files\\gs', 'C:\\Program Files (x86)\\gs']) {
      if (!existsSync(root)) continue;
      for (const v of readdirSync(root).filter((d) => d.startsWith('gs')).sort().reverse())
        for (const exe of ['gswin64c.exe', 'gswin32c.exe']) { const p = join(root, v, 'bin', exe); if (existsSync(p)) return p; }
    }
    throw new Error('Ghostscript not found. Install the 64-bit AGPL release from ghostscript.com.');
  }
  return 'gs';
}
const GS = findGhostscript();
const gs = (args, timeout = 180_000) => spawnSync(GS, ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', ...args], { timeout });

// Section → its ISO heading, matched only where a line STARTS with it (optionally "3." / "3 "), so a cross-reference
// like "(see chapter 4: Access to the Occupants)" never counts. Order = order in an ISO guide.
const SECTIONS = ['identify', 'stabilize', 'disable', 'cut', 'battery', 'fire', 'water', 'tow'];
const H = (words) => new RegExp(`^\\s*(?:\\d{1,2}\\s*[.)]?\\s+)?(?:${words})`, 'i');
const HEAD = {
  identify: H('identification|recogni[sz]ing|recognition'),
  stabilize: H('immobili[sz]ation|stabili[sz]ation|immobili[sz]e'),
  disable: H('disable direct hazards|disabling direct hazards|disable direct|disabling the (?:high|hv)|disable the (?:high|hv)|shut ?down procedure|high[- ]voltage (?:system )?shut ?down'),
  cut: H('access to (?:the )?occupants|extrication|rescue cutting'),
  battery: H('stored energy|liquids,? gases'),
  fire: H('in case of fire|fire ?fighting|firefighting|vehicle fire'),
  water: H('in case of submersion|submersion|in case of (?:water|flood)'),
  tow: H('towing|transport(?:ation)?,? ?(?:/|and)? ?storage|transportation'),
};
// Sections the app has no tab for — they still end the section before them.
const LEGEND = H('explanation of (?:the )?pictograms|pictograms used|legend');
const STOP = H('important additional information|additional information|explanation of (?:the )?pictograms|pictograms|legend|glossary|revision history');
const KEEP = { identify: 1, stabilize: 2, disable: 2, cut: 2, battery: 2, fire: 1, water: 1, tow: 1 };

const { guides, from } = await loadGuides();
const LOCAL = from === 'out/downloaded.json';
mkdirSync('out/tmp-sec', { recursive: true });
const OUT = 'out/sections.json';
const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const todo = guides.filter((g) => g.make && g.model && g.sha256 && (SHEETS ? g.docType === 'rescue_sheet' : g.docType !== 'rescue_sheet') && !g.fromErg &&
  (LOCAL ? g.pdfFile && existsSync(g.pdfFile) : g.file || g.sourceUrl) && (!ONLY || `${g.make} ${g.model}`.toLowerCase().includes(ONLY)));
console.log(`${todo.length} ${SHEETS ? 'rescue sheets' : 'full guides'} to sort into sections${ONLY ? ` (matching "${ONLY}")` : ''}.`);
if (REDO) {
  const ap = 'out/sections-approved.json';
  const appr = existsSync(ap) ? JSON.parse(readFileSync(ap, 'utf8')) : null;
  if (appr) writeFileSync('out/sections-approved.backup.json', JSON.stringify(appr, null, 1));
  for (const g of todo) { delete done[g.key]; if (appr) delete appr[g.key]; }
  if (appr) writeFileSync(ap, JSON.stringify(appr, null, 1));
  console.log(`Redo: ${todo.length} guides will be sorted again; their old approvals were set aside.`);
}

async function pdfOf(g, tmp) {
  if (LOCAL) return g.pdfFile;
  // Rescue sheets are published as page pictures only (file: ''): read the maker's original PDF from NHTSA instead.
  const url = g.file ? `${PUBLIC_BASE}/${g.file}` : g.sourceUrl;
  if (!url) throw new Error('no PDF on the server and no NHTSA link');
  const res = await fetch(url, { signal: AbortSignal.timeout(180000), headers: { 'User-Agent': 'Mozilla/5.0 FULLCHARGE section tool' } });
  if (!res.ok) throw new Error(`PDF: HTTP ${res.status}`);
  const p = `${tmp}/doc.pdf`;
  writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  return p;
}

/** Page texts (top lines + all), by page number. */
function readText(pdf, tmp) {
  const dir = `${tmp}/txt`; mkdirSync(dir, { recursive: true });
  gs(['-sDEVICE=txtwrite', `-sOutputFile=${dir}/t%d.txt`, pdf]);
  return readdirSync(dir).map((f) => {
    const t = readFileSync(join(dir, f), 'utf8');
    const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return { page: Number(f.match(/\d+/)[0]), top: lines.slice(0, 8).join(' '), lines, all: t };
  }).sort((a, b) => a.page - b.page);
}

/** Standard headings: a section starts on the page where a line BEGINS with its ISO heading — anywhere on the page
 *  (sections often start halfway down). Contents pages skipped. Each section runs until the next heading of any kind. */
function byHeadings(pages, sheet = false) {
  const ALL = { ...HEAD, stop: STOP };
  const found = {}, stops = [];
  for (const p of pages) {
    const lines = p.lines ?? p.all.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const hit = (re) => lines.some((l) => re.test(l));
    const kinds = Object.keys(HEAD).filter((s) => hit(HEAD[s]));
    if (!sheet && (kinds.length >= 5 || /table of contents|\bcontents\b/i.test(p.top))) continue; // contents / index page (guides only)
    for (const [s, re] of Object.entries(ALL)) {
      if (s === 'stop') { if (hit(re)) stops.push(p.page); continue; }
      if (!found[s] && hit(re)) found[s] = p.page;
    }
  }
  const marks = [...Object.values(found), ...stops].sort((a, b) => a - b);
  const range = (s) => {
    const start = found[s]; if (!start) return [];
    const next = marks.find((m) => m > start) ?? pages.length + 1; // same-page sections: still keep the start page
    const out = [];
    for (let n = start; (n < next || n === start) && out.length < (sheet ? 1 : KEEP[s]); n++) out.push(n);
    return out;
  };
  const out = {};
  for (const s of SECTIONS) { const r = range(s); if (r.length) out[s] = r; }
  if (sheet) {
    // Cut: newer sheets (ISO 17840-1:2022, sections on coloured bars) → section "4. Access to the occupants" itself.
    // Older one-drawing sheets (no such heading) → the drawing (page 1). Either way + the legend (pictogram key).
    const leg = pages.find((p) => (p.lines ?? []).some((l) => LEGEND.test(l)))?.page;
    out.cut = [...new Set([out.cut?.[0] ?? 1, leg].filter(Boolean))];
  }
  return out;
}

/** No standard headings: Gemini sorts every page (guides up to 60 pages; longer ones: first 60). */
async function byGemini(g, pdf, total, tmp) {
  if (!KEY) throw new Error(FREE ? 'no standard ISO headings (left for Gemini or by hand)' : 'no standard headings and no GEMINI_API_KEY set');
  const pages = Array.from({ length: Math.min(total, 60) }, (_, i) => i + 1);
  // ONE request per guide (free-tier keys allow only a few a minute): every page, small.
  const label = {}, parts = [], ok = [];
  for (const p of pages) {
    const out = `${tmp}/lo${p}.png`;
    gs(['-sDEVICE=png16m', '-r72', `-dFirstPage=${p}`, `-dLastPage=${p}`, '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-sOutputFile=${out}`, pdf]);
    if (!existsSync(out)) continue;
    parts.push({ text: `Image = page ${p}` });
    parts.push({ inline_data: { mime_type: 'image/jpeg', data: (await sharp(out).resize({ width: 640, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()).toString('base64') } });
    ok.push(p);
  }
  if (!ok.length) throw new Error('could not render any page');
  parts.push({ text: `These are pages of the ${g.make} ${g.model} manufacturer emergency response guide. Sort each page into the ISO 17840-3
section it belongs to: identify (identification / recognising the vehicle), stabilize (immobilise, stabilise, chock,
lifting points), disable (disable direct hazards, shut down the high-voltage system), cut (access to occupants, cut zones, extrication), battery (stored energy:
high-voltage battery, fluids, gases), fire (in case of fire), water (in case of submersion), tow (towing, transport, storage),
or none (cover, contents, legal, glossary, anything else). Use the page labels.` });
  const a = await geminiJSON({ key: KEY, model: MODEL, parts, schema: { type: 'OBJECT', required: ['pages'], properties: { pages: { type: 'ARRAY', items: { type: 'OBJECT', required: ['page', 'section'], properties: { page: { type: 'INTEGER' }, section: { type: 'STRING', enum: [...SECTIONS, 'none'] } } } } } } });
  for (const x of a.pages ?? []) if (ok.includes(x.page) && x.section !== 'none') label[x.page] = x.section;
  const out = {};
  for (const s of SECTIONS) {
    const ps = Object.entries(label).filter(([, v]) => v === s).map(([p]) => Number(p)).sort((a, b) => a - b).slice(0, KEEP[s]);
    if (ps.length) out[s] = ps;
  }
  return out;
}

/** WebP per page, 300 dpi (iPad) + 200 dpi (iPhone) — same as the rescue sheets. */
/** Rescue sheets print each section heading on a coloured bar across the page ("6. In case of fire" on red…).
 *  Finds those bars on a rendered page: rows where at least half the width is filled (coloured or grey) — text rows are sparse. Returns [top, bottom] as page fractions. */
export function barsFromRGB(data, w, h, ch = 3) {
  const bars = []; let start = -1;
  for (let y = 0; y <= h; y++) {
    let n = 0;
    if (y < h) for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * ch, r = data[i], g = data[i + 1], b = data[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 90 || r + g + b < 690) n++; // coloured bar, or a grey/dark filled bar
    }
    const isBar = y < h && n > w * 0.25; // half the sampled pixels (every 2nd) = half the width
    if (isBar && start < 0) start = y;
    if (!isBar && start >= 0) { if (y - start >= h * 0.006 && y - start <= h * 0.06) bars.push([start / h, y / h]); start = -1; }
  }
  return bars;
}
/** Sections (and the no-tab sections that end them) whose heading is on this page, in reading order. */
function headingsOn(lines) {
  const out = [];
  for (const l of lines) {
    const t = l.trim();
    const k = SECTIONS.find((s) => HEAD[s].test(t)) ?? (LEGEND.test(t) ? 'legend' : STOP.test(t) ? 'stop' : null);
    if (k && out[out.length - 1] !== k) out.push(k);
  }
  return out;
}
/** Crop band for section `sec` on one sheet page: from its bar down to the next bar (or the page end). null = can't tell. */
async function cropFor(png, lines, sec) {
  const order = headingsOn(lines);
  const idx = order.indexOf(sec);
  if (idx < 0) return null;
  const { data, info } = await sharp(png).resize({ width: 600 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bars = barsFromRGB(data, info.width, info.height, info.channels);
  if (bars.length !== order.length) return null; // headings and bars don't line up: show the whole page, flag it
  const top = Math.max(0, bars[idx][0] - 0.004), bottom = idx + 1 < bars.length ? bars[idx + 1][0] - 0.002 : 0.985;
  return bottom - top > 0.05 ? [top, bottom] : null;
}

async function render(pdf, id, sec, pages, tmp, crops = {}) {
  const sets = { 200: { pages: [], bytes: 0 }, 300: { pages: [], bytes: 0 } };
  for (const n of pages) {
    const png = `${tmp}/hi${n}.png`;
    if (!existsSync(png)) gs(['-sDEVICE=png16m', '-r300', `-dFirstPage=${n}`, `-dLastPage=${n}`, '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-sOutputFile=${png}`, pdf]);
    if (!existsSync(png)) continue;
    const meta = await sharp(png).metadata();
    const c = crops[n]; // [top, bottom] fraction: the section's own band of the sheet page
    const ext = c ? { left: 0, top: Math.round(c[0] * meta.height), width: meta.width, height: Math.round((c[1] - c[0]) * meta.height) } : null;
    for (const [dpi, scale] of [[300, 1], [200, 2 / 3]]) {
      const w = Math.round(meta.width * scale), h = Math.round((ext ? ext.height : meta.height) * scale);
      const buf = await (ext ? sharp(png).extract(ext) : sharp(png)).resize(w, h).flatten({ background: '#ffffff' }).webp({ quality: 80, effort: 6 }).toBuffer();
      // Crops get their band in the name: uploads are write-once (1-year cache), so a crop must never reuse a whole-page path.
      const file = `img/${id}/${sec}/${dpi}/p${n}${c ? `-c${Math.round(c[0] * 1000)}-${Math.round(c[1] * 1000)}` : ''}.webp`;
      mkdirSync(`out/img/${id}/${sec}/${dpi}`, { recursive: true });
      writeFileSync(`out/${file}`, buf);
      sets[dpi].pages.push({ file, w, h, bytes: buf.length });
      sets[dpi].bytes += buf.length;
    }
  }
  return sets;
}

let n = 0;
const failed = [];
for (const g of todo) {
  n++;
  if (done[g.key]?.src === g.sha256) continue;
  const label = `${g.make} ${g.model} ${g.years ?? ''}`.trim();
  const twin = Object.values(done).find((d) => d.src === g.sha256); // same PDF under another listing: reuse
  if (twin) { done[g.key] = { ...twin, label }; continue; }
  const tmp = `out/tmp-sec/${n}`;
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  try {
    const pdf = await pdfOf(g, tmp);
    const pages = readText(pdf, tmp);
    let found = byHeadings(pages, SHEETS), method = 'headings';
    if (Object.keys(found).length < (SHEETS ? 3 : 4)) { found = await byGemini(g, pdf, pages.length, tmp); method = 'gemini'; }
    const id = `sec-${g.sha256.slice(0, 32)}`;
    rmSync(`out/img/${id}`, { recursive: true, force: true });
    const sections = {};
    // Self-check: does each picked page actually carry that section's words? Unconfirmed pages are flagged for review.
    const linesOf = Object.fromEntries(pages.map((p) => [p.page, p.lines ?? p.all.split(/\r?\n/)]));
    const okOn = (s, n) => (SHEETS && s === 'cut') || (linesOf[n] ?? []).some((l) => HEAD[s].test(l.trim()));
    for (const [s, ps] of Object.entries(found)) {
      // Rescue sheets: each tab shows just its section (heading bar down to the next bar). Cut stays whole pages.
      const crops = {}; let cropMiss = false;
      if (SHEETS) {
        for (const n of ps) {
          // Which band on this page: the section's own; for Cut, its own band or the legend's; none = whole page
          // (older one-drawing sheets: the drawing IS the cut picture, so whole is right there).
          const here = headingsOn(linesOf[n] ?? []);
          const want = s !== 'cut' ? s : here.includes('cut') ? 'cut' : here.includes('legend') ? 'legend' : null;
          if (!want) continue;
          const png = `${tmp}/hi${n}.png`;
          if (!existsSync(png)) gs(['-sDEVICE=png16m', '-r300', `-dFirstPage=${n}`, `-dLastPage=${n}`, '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-sOutputFile=${png}`, pdf]);
          const c = existsSync(png) ? await cropFor(png, linesOf[n] ?? [], want) : null;
          if (c) crops[n] = c; else cropMiss = true;
        }
      }
      const sets = await render(pdf, id, s, ps, tmp, crops);
      if (sets['200'].pages.length) sections[s] = { pages: ps, sets, ok: ps.map((n) => okOn(s, n) && !(SHEETS && !crops[n] && (s !== 'cut' || headingsOn(linesOf[n] ?? []).some((k) => k === 'cut' || k === 'legend')))), ...(cropMiss ? { whole: true } : {}) };
    }
    done[g.key] = { src: g.sha256, label, method, total: pages.length, sections, doc: SHEETS ? 'sheet' : 'guide' };
    console.log(`  ${label}: ${method} · ${SECTIONS.filter((s) => sections[s]).map((s) => `${s} p.${sections[s].pages.join('-')}`).join(' · ') || 'nothing found'}`);
  } catch (e) {
    if (e instanceof QuotaError) { console.log(`\n⚠ ${e.message}`); rmSync(tmp, { recursive: true, force: true }); break; }
    failed.push(`${label}: ${String(e.message).slice(0, 100)}`);
  }
  finally { rmSync(tmp, { recursive: true, force: true }); }
  if (n % 10 === 0) { console.log(`${n}/${todo.length}`); writeFileSync(OUT, JSON.stringify(done, null, 1)); }
}
writeFileSync(OUT, JSON.stringify(done, null, 1));

// ---- review page: per guide, each section's page(s); click to drop a wrong one ----
const approved = existsSync('out/sections-approved.json') ? JSON.parse(readFileSync('out/sections-approved.json', 'utf8')) : null;
const NAME = { stabilize: 'Stabilize', disable: 'Disable', cut: SHEETS ? 'Cut (access to occupants / drawing + legend)' : 'Cut (access)', fire: 'Fire', water: 'Water', battery: 'Battery', tow: 'Tow', identify: 'ID check' };
const ORDER = ['stabilize', 'disable', 'cut', 'fire', 'water', 'battery', 'tow', 'identify'];
const flagged = (d) => Object.values(d.sections ?? {}).some((x) => x.ok?.includes(false)) || d.method === 'gemini';
const rows = Object.entries(done).filter(([, d]) => Object.keys(d.sections ?? {}).length && (d.doc === 'sheet') === SHEETS)
  .sort((a, b) => Number(flagged(b[1])) - Number(flagged(a[1])) || a[1].label.localeCompare(b[1].label)) // flagged first
  .map(([k, d]) => [k, { label: d.label, method: d.method, flag: flagged(d), secs: ORDER.filter((s) => d.sections[s]).map((s) => [s, d.sections[s].pages, d.sections[s].sets['200'].pages.map((p) => p.file), d.sections[s].ok ?? []]) }]);
writeFileSync('out/sections-review.html', `<!doctype html><meta charset="utf-8"><title>Approve ${SHEETS ? 'rescue sheet' : 'guide'} sections</title>
<style>body{font:15px system-ui;background:#111;color:#eee;margin:16px}h2{font-size:18px;margin:26px 0 4px}.s{display:inline-block;vertical-align:top;margin:4px 10px 4px 0}
.s b{display:block;color:#ffd60a;margin-bottom:3px}.pg{display:inline-block;margin:2px;border:4px solid #2ecc40;border-radius:6px;cursor:pointer;background:#fff}.pg.off{border-color:#555;opacity:.3}.pg[style*=dashed]{border-color:#ffd60a}
.pg img{height:190px;display:block}.q{color:#999;font-size:13px}#bar{position:sticky;top:0;background:#111;padding:10px 0;z-index:2}button{font:15px system-ui;padding:6px 12px}</style>
<div id="bar"><button onclick="save()">Save approvals</button> Green = shown on that tab. Yellow dashed = the section's words weren't found on that page: look closely. Guides marked CHECK are at the top. Click a page that isn't that section to drop it. Move sections-approved.json into out\\, then npm run publish:extras.</div><div id="l"></div>
<script>const R=${JSON.stringify(rows)},N=${JSON.stringify(NAME)};
const A0=${JSON.stringify(approved)}||{};const A={...A0,...Object.fromEntries(R.map(([k,d])=>[k,A0[k]??Object.fromEntries(d.secs.map(([s,p])=>[s,p.slice()]))]))};
// guides not yet approved start all green
const l=document.getElementById('l');
for(const [k,d] of R){const h=document.createElement('h2');h.textContent=d.label;l.appendChild(h);const q=document.createElement('div');q.className='q';q.textContent=(d.flag?'CHECK — ':'')+(d.method==='headings'?'found by ISO headings':'sorted by Gemini');if(d.flag)q.style.color='#ffd60a';l.appendChild(q);
for(const [s,pages,files,ok] of d.secs){const box=document.createElement('div');box.className='s';box.innerHTML='<b>'+N[s]+'</b>';
pages.forEach((p,i)=>{const e=document.createElement('div');const on=(A[k]?.[s]||[]).includes(p);e.className='pg'+(on?'':' off');if(ok[i]===false)e.style.borderStyle='dashed';e.title='page '+p+(ok[i]===false?' — section words not found on this page, check it':'');e.innerHTML='<img loading=lazy src="'+files[i]+'">';
e.onclick=()=>{A[k]=A[k]||{};const st=new Set(A[k][s]||[]);st.has(p)?st.delete(p):st.add(p);A[k][s]=pages.filter(x=>st.has(x));e.className='pg'+(st.has(p)?'':' off');};box.appendChild(e);});l.appendChild(box);}}
function save(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(A,null,1)]));a.download='sections-approved.json';a.click();}</script>`);

const all = Object.values(done);
console.log(`\nSorted ${all.length} guides: ${all.filter((d) => d.method === 'headings').length} by ISO headings, ${all.filter((d) => d.method === 'gemini').length} by Gemini.`);
for (const s of ORDER) console.log(`  ${NAME[s]}: ${all.filter((d) => d.sections?.[s]).length}`);
console.log('Next: open out\\sections-review.html, drop wrong pages, Save approvals, move sections-approved.json into out\\, npm run publish:extras.');
if (failed.length) console.log(`Failed (${failed.length}):\n  ${failed.slice(0, 30).join('\n  ')}`);
writeFileSync('out/sections-failed.txt', failed.join('\n') + (failed.length ? '\n' : ''));
