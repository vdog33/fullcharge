// Brand logos cut from the manufacturer's OWN document: the logo printed in the header of page 1 of its rescue sheet
// (else the cover of its emergency response guide). No AI, no outside image sites. Same idea as sideview.mjs.
//
//   node logos-sheet.mjs find   -> for every brand without assets/brands/<brand>.png: candidate crops from the sheet
//                                  header into out/logo-cands/, a first pick into assets/brands/, and
//                                  out/logos-sheet-picks.json. Brands with no usable sheet are listed in
//                                  out/logos-no-sheet.txt (logos.mjs can try Wikimedia for those).
//   node logos-sheet.mjs cands  -> out/logo-cands-sheet.png: every candidate, numbered, per brand (for review)
//
// Overrides (tools/nhtsa/logos-overrides.json): { "Mack": 2 } = use candidate #2; { "Pierce": "none" } = initials;
// { "Ram": "wiki" } = skip the sheet, let Wikimedia try. The owner approves the result before it's merged.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { loadGuides, PUBLIC_BASE } from './guides-source.mjs';

const MODE = process.argv[2];
const AUTO = process.argv.includes('--auto'); // automatic first picks (unreliable — kept for reference)
const ASSETS = new URL('../../assets/brands/', import.meta.url);
const slug = (make) => make.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
mkdirSync('out/logo-cands', { recursive: true });
mkdirSync('out/logo-pages', { recursive: true });
const OVER = existsSync('logos-overrides.json') ? JSON.parse(readFileSync('logos-overrides.json', 'utf8')) : {};

/** Up to 3 documents per brand: rescue sheets with page images first, then any guide (PDF) — ERG covers carry logos too. */
function docsFor(guides, make) {
  const mine = guides.filter((g) => g.make === make && (g.images || g.file));
  const rank = (g) => (g.images ? 0 : 2) + (g.docType === 'rescue_sheet' ? 0 : 1);
  return mine.sort((a, b) => rank(a) - rank(b)).slice(0, 3);
}

/** Page `n` as an image: the published page image when there is one, else rendered from the PDF (pdftoppm, 200 dpi). */
async function pageImage(g, n = 1) {
  if (g.images && n === 1) return page1(g);
  if (!g.file) return null;
  const { execFileSync } = await import('node:child_process');
  const base = `out/logo-pages/${String(g.sha256 ?? g.file).replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}`;
  const pdf = `${base}.pdf`, out = `${base}-p${n}`;
  if (!existsSync(`${out}.png`)) {
    if (!existsSync(pdf)) {
      const r = await fetch(`${PUBLIC_BASE}/${g.file}`, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) return null;
      writeFileSync(pdf, Buffer.from(await r.arrayBuffer()));
    }
    try { execFileSync('pdftoppm', ['-r', '200', '-f', String(n), '-l', String(n), '-png', '-singlefile', pdf, out]); } catch { return null; }
  }
  return existsSync(`${out}.png`) ? `${out}.png` : null;
}

async function page1(g) {
  const set = g.images?.['300'] ?? g.images?.['200'] ?? Object.values(g.images ?? {})[0];
  const p = set?.pages?.[0];
  if (!p) return null;
  const local = `out/logo-pages/${p.file.replace(/[^a-z0-9.]+/gi, '_')}`;
  if (!existsSync(local)) {
    const r = await fetch(`${PUBLIC_BASE}/${p.file}`, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) return null;
    writeFileSync(local, Buffer.from(await r.arrayBuffer()));
  }
  return local;
}

/** Blobs in the page header that look like a logo: not text lines, not the title, in a corner or colourful.
 *  Returns [x, y, w, h] fractions of the page, best first. Pure enough to test with a synthetic page. */
export function logoBoxes(rgb, w, h) {
  const top = Math.round(h * 0.24); // header band
  const ink = new Uint8Array(w * top), sat = new Float32Array(w * top);
  for (let i = 0; i < w * top; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    ink[i] = mx < 215 || mx - mn > 45 ? 1 : 0; // dark, or clearly coloured
    sat[i] = mx - mn;
  }
  const R = 4, W1 = w + 1, S = new Int32Array(W1 * (top + 1));
  for (let y = 0; y < top; y++) for (let x = 0, row = 0; x < w; x++) { row += ink[y * w + x]; S[(y + 1) * W1 + x + 1] = S[y * W1 + x + 1] + row; }
  const on = new Uint8Array(w * top);
  for (let y = 0; y < top; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), x1 = Math.min(w, x + R + 1), y1 = Math.min(top, y + R + 1);
    on[y * w + x] = S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0] > 2 ? 1 : 0;
  }
  const seen = new Uint8Array(w * top), out = [];
  for (let i = 0; i < w * top; i++) {
    if (!on[i] || seen[i]) continue;
    let minX = w, minY = top, maxX = 0, maxY = 0, n = 0, s = 0; const st = [i]; seen[i] = 1;
    while (st.length) {
      const j = st.pop(), x = j % w, y = (j / w) | 0; n++; s += sat[j];
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < w * top && on[k] && !seen[k] && Math.abs((k % w) - x) <= 1) { seen[k] = 1; st.push(k); }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1, ar = bw / bh;
    if (bw < w * 0.04 || bh < h * 0.012) continue;            // specks
    if (bw > w * 0.6 || bh > h * 0.2) continue;               // header bars, frames, big drawings
    if (ar > 9 || ar < 0.33) continue;                        // a line of text / a rule
    const cx = (minX + bw / 2) / w;
    const corner = cx < 0.3 || cx > 0.7 ? 2 : 0;              // logos sit in a corner; the title sits in the middle
    const colour = Math.min(2, (s / n) / 60);                 // coloured marks score higher
    const high = 1 - minY / top;                              // nearer the top
    const size = Math.min(1.5, (bw * bh) / (w * h) * 120);    // not too tiny
    out.push({ box: [minX / w, minY / h, bw / w, bh / h], score: corner + colour + high + size });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5).map((o) => o.box.map((v) => Math.round(v * 1000) / 1000));
}

/** Remove thin ruled lines (sheet borders / table rules) running along the edges of a crop: a row or column near the
 *  edge that is mostly dark from end to end is a line, not part of a logo. */
async function stripEdgeLines(png) {
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const darkRow = (y) => { let n = 0; for (let x = 0; x < W; x++) if (data[y * W + x] < 140) n++; return n / W; };
  const darkCol = (x) => { let n = 0; for (let y = 0; y < H; y++) if (data[y * W + x] < 140) n++; return n / H; };
  const blankRow = (y) => darkRow(y) < 0.01, blankCol = (x) => darkCol(x) < 0.01;
  const edge = (n) => Math.max(2, Math.round(n * 0.2)); // only look in the outer 20%
  let t = 0, b = H - 1, l = 0, r = W - 1;
  for (let y = 0; y < edge(H); y++) if (darkRow(y) > 0.6) t = y + 1; else if (!blankRow(y) && y > t + 2) break;
  for (let y = H - 1; y > H - 1 - edge(H); y--) if (darkRow(y) > 0.6) b = y - 1; else if (!blankRow(y) && y < b - 2) break;
  for (let x = 0; x < edge(W); x++) if (darkCol(x) > 0.6) l = x + 1; else if (!blankCol(x) && x > l + 2) break;
  for (let x = W - 1; x > W - 1 - edge(W); x--) if (darkCol(x) > 0.6) r = x - 1; else if (!blankCol(x) && x < r - 2) break;
  if (r - l < 10 || b - t < 10) return png;
  return sharp(png).extract({ left: l, top: t, width: r - l + 1, height: b - t + 1 }).png().toBuffer();
}

async function crop(file, [x, y, bw, bh], dest) {
  const meta = await sharp(file).rotate().toBuffer({ resolveWithObject: true }).then((r) => r.info);
  const pad = 0.006;
  const left = Math.max(0, Math.floor((x - pad) * meta.width)), top = Math.max(0, Math.floor((y - pad) * meta.height));
  const width = Math.min(meta.width - left, Math.ceil((bw + 2 * pad) * meta.width)), height = Math.min(meta.height - top, Math.ceil((bh + 2 * pad) * meta.height));
  // cut the box FIRST (sharp otherwise runs trim on the whole page before extract, shifting the box), then trim
  const cut0 = await sharp(await sharp(file).rotate().toBuffer()).flatten({ background: '#fff' }).extract({ left, top, width, height }).png().toBuffer();
  const cut = await stripEdgeLines(cut0);
  const buf = await sharp(cut).trim({ background: '#ffffff', threshold: 30 }).resize(480, 240, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  writeFileSync(dest, buf);
}

if (MODE === 'find') {
  const { guides } = await loadGuides();
  const seed = JSON.parse(readFileSync(new URL('../../src/data/fullcharge-data.json', import.meta.url))).vehicles;
  const makes = [...new Set([...guides.map((g) => g.make), ...seed.map((v) => v.make)].filter(Boolean))].sort()
    .filter((m) => !existsSync(new URL(`${slug(m)}.png`, ASSETS)));
  console.log(`${makes.length} brands without a logo.`);
  const picks = {}, noSheet = [];
  for (const make of makes) {
    if (OVER[make] === 'wiki' || OVER[make] === 'none') { if (OVER[make] === 'wiki') noSheet.push(make); picks[make] = OVER[make]; continue; }
    const docs = guides.filter((g) => g.make === make && g.images)
      .sort((a, b) => (a.docType === 'rescue_sheet' ? 0 : 1) - (b.docType === 'rescue_sheet' ? 0 : 1)).slice(0, 2);
    const ov = OVER[make];
    if (ov && typeof ov === 'object' && Array.isArray(ov.box)) {   // box marked by eye on the page image
      const file = await pageImage(docsFor(guides, make)[(ov.doc ?? 1) - 1], ov.page ?? 1).catch(() => null);
      if (file) {
        try { await crop(file, ov.box, new URL(`${slug(make)}.png`, ASSETS)); picks[make] = { doc: ov.doc ?? 1, box: ov.box, from: docs[(ov.doc ?? 1) - 1]?.title }; console.log(`${make}: cropped marked box`); }
        catch (e) { const m = await sharp(file).metadata(); picks[make] = `crop failed: ${e.message}`; console.log(`${make}: CROP FAILED ${e.message} (page ${m.width}x${m.height}, orientation ${m.orientation ?? '-'})`); }
      }
      continue;
    }
    const cands = [];
    for (const g of docs) {
      const file = await page1(g).catch(() => null);
      if (!file) continue;
      const { data, info } = await sharp(file).flatten({ background: '#fff' }).removeAlpha().resize({ width: 600 }).raw().toBuffer({ resolveWithObject: true });
      for (const box of logoBoxes(data, info.width, info.height)) cands.push({ file, box, doc: g.title ?? g.model ?? g.docType });
    }
    if (!cands.length) { noSheet.push(make); picks[make] = 'no-sheet'; console.log(`${make}: no sheet header found`); continue; }
    if (!AUTO) { picks[make] = 'waiting for a marked box'; continue; }
    for (const [i, c] of cands.entries()) await crop(c.file, c.box, `out/logo-cands/${slug(make)}-${i + 1}.png`).catch(() => {});
    const n = typeof OVER[make] === 'number' ? OVER[make] : 1;
    const chosen = `out/logo-cands/${slug(make)}-${n}.png`;
    if (existsSync(chosen)) { writeFileSync(new URL(`${slug(make)}.png`, ASSETS), readFileSync(chosen)); picks[make] = { candidate: n, of: cands.length, from: cands[n - 1]?.doc }; }
    console.log(`${make}: ${cands.length} candidate(s), using #${n}`);
  }
  writeFileSync('out/logos-sheet-picks.json', JSON.stringify(picks, null, 1));
  writeFileSync('out/logos-no-sheet.txt', noSheet.join('\n') + (noSheet.length ? '\n' : ''));
  // the contact sheet (logos.mjs sheet) reads the brand list from logos-approved.json
  writeFileSync('out/logos-approved.json', JSON.stringify(Object.fromEntries(makes.map((m) => [m, 'sheet'])), null, 1));
  console.log(`Done. ${noSheet.length} with no usable sheet: ${noSheet.join(', ') || '—'}`);
} else if (MODE === 'pages') {
  // Page 1 of up to 2 documents per missing brand, with a labelled 10% grid, for marking the logo box by eye.
  const { guides } = await loadGuides();
  const seed = JSON.parse(readFileSync(new URL('../../src/data/fullcharge-data.json', import.meta.url))).vehicles;
  const makes = [...new Set([...guides.map((g) => g.make), ...seed.map((v) => v.make)].filter(Boolean))].sort()
    .filter((m) => !existsSync(new URL(`${slug(m)}.png`, ASSETS)));
  mkdirSync('out/pages', { recursive: true });
  const index = [], json = [];
  for (const make of makes) {
    const docs = docsFor(guides, make);
    for (const [i, g] of docs.entries()) for (const pg of (g.images ? [1] : [1, 2])) {
      const file = await pageImage(g, pg).catch(() => null);
      if (!file) continue;
      const img = sharp(file).flatten({ background: '#fff' }).resize({ width: 900 });
      const m = await img.clone().jpeg().toBuffer({ resolveWithObject: true });
      const W = m.info.width, H = m.info.height;
      let grid = '';
      for (let k = 1; k < 10; k++) {
        grid += `<line x1="${W * k / 10}" y1="0" x2="${W * k / 10}" y2="${H}" stroke="#f0f" stroke-width="1" opacity=".55"/><text x="${W * k / 10 + 2}" y="14" font-size="13" fill="#f0f" font-family="Arial">${k / 10}</text>`;
        grid += `<line x1="0" y1="${H * k / 10}" x2="${W}" y2="${H * k / 10}" stroke="#f0f" stroke-width="1" opacity=".55"/><text x="2" y="${H * k / 10 - 2}" font-size="13" fill="#f0f" font-family="Arial">${k / 10}</text>`;
      }
      const out = `out/pages/${slug(make)}-${i + 1}-p${pg}.jpg`;
      await sharp(m.data).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${grid}</svg>`) }]).jpeg({ quality: 70 }).toFile(out);
      await sharp(file).flatten({ background: '#fff' }).resize({ width: 1000 }).jpeg({ quality: 72 }).toFile(out.replace('.jpg', '-clean.jpg')); // for the crop page
      index.push(`${make}\tdoc ${i + 1}\tpage ${pg}\t${g.docType}\t${g.title ?? g.model ?? ''}\t${out}`);
      json.push({ make, doc: i + 1, page: pg, type: g.docType, title: g.title ?? g.model ?? '', file: out.replace('out/pages/', '') });
    }
    if (!docs.length) index.push(`${make}\t(no document with page images)`);
  }
  writeFileSync('out/pages/index.txt', index.join('\n') + '\n');
  writeFileSync('out/pages/index.json', JSON.stringify(json, null, 1));
  console.log(`${index.length} page images in out/pages/`);
} else if (MODE === 'cands') {
  const picks = JSON.parse(readFileSync('out/logos-sheet-picks.json', 'utf8'));
  const rows = Object.entries(picks).filter(([, p]) => typeof p === 'object');
  const CELL = 200, LABEL = 230, H = 120;
  const tiles = [];
  for (const [r, [make, p]] of rows.entries()) {
    tiles.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL}" height="${H}"><text x="8" y="${H / 2 + 7}" font-family="Arial" font-size="20" fill="#fff">${make.replace(/&/g, '&amp;')}</text></svg>`), left: 0, top: r * H });
    for (let i = 1; i <= p.of; i++) {
      const f = `out/logo-cands/${slug(make)}-${i}.png`;
      const x = LABEL + (i - 1) * CELL, y = r * H;
      tiles.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CELL - 10}" height="${H - 10}"><rect width="100%" height="100%" fill="#fff" stroke="${i === p.candidate ? '#2ecc40' : '#888'}" stroke-width="${i === p.candidate ? 6 : 2}"/><text x="6" y="20" font-family="Arial" font-size="18" fill="#c00">${i}</text></svg>`), left: x, top: y });
      if (existsSync(f)) {
        const img = await sharp(f).resize(CELL - 40, H - 40, { fit: 'inside' }).png().toBuffer();
        const m = await sharp(img).metadata();
        tiles.push({ input: img, left: x + Math.round((CELL - 10 - m.width) / 2), top: y + Math.round((H - 10 - m.height) / 2) });
      }
    }
  }
  const maxC = Math.max(1, ...rows.map(([, p]) => p.of));
  await sharp({ create: { width: LABEL + maxC * CELL, height: Math.max(1, rows.length) * H, channels: 4, background: '#202020' } })
    .composite(tiles).png().toFile('out/logo-cands-sheet.png');
  console.log(`out/logo-cands-sheet.png — ${rows.length} brands`);
}
