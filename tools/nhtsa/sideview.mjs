// Vehicle pictures for "Is this the right vehicle?" and the search lists: the SIDE-VIEW DRAWING cut cleanly off page 1
// of the manufacturer's rescue sheet (the maker's own drawing, nothing generated). You check every one.
//
//   npm run sideview:find    -> finds the drawings on each sheet's page 1 (no AI, free) and opens out\sideview-review.html:
//                               the green box is the pick — click another box, or drag on the page to draw your own,
//                               or "No good drawing". Save approvals, move sideview-approved.json into out\
//   npm run sideview:build   -> crops the approved boxes into out\sideviews\ + out\sideviews.json
//   npm run publish:extras   -> ships them (they replace the stretched strip of the sheet in the app)
//
// Re-running find keeps your approvals; only new sheets need a look.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const sharp = (await import('sharp').catch(() => ({ default: null }))).default;
import { photoKey } from '../../src/lib/match-core.ts';
import { loadGuides, PUBLIC_BASE } from './guides-source.mjs';

const MODE = import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/').split('/').pop() ?? '') ? process.argv[2] : null;
mkdirSync('out/sideview-pages', { recursive: true });
const APPROVED = 'out/sideview-approved.json';
const approved = existsSync(APPROVED) ? JSON.parse(readFileSync(APPROVED, 'utf8')) : {};

/** Page 1 of the sheet, as published (300 dpi when there is one). Cached in out\sideview-pages\. */
async function pageOf(g) {
  const set = g.images?.['300'] ?? g.images?.['200'];
  const p = set?.pages?.[0];
  if (!p) return null;
  const local = `out/sideview-pages/${p.file.split('/').pop()}`;
  if (!existsSync(local)) {
    const r = await fetch(`${PUBLIC_BASE}/${p.file}`, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`page image HTTP ${r.status}`);
    writeFileSync(local, Buffer.from(await r.arrayBuffer()));
  }
  return local;
}

/** Drawings on the page: dark ink, smeared so each drawing becomes one blob, then connected regions.
 *  Returns boxes as fractions of the page [x, y, w, h], wide ones first by height on the page (side view is usually on top). */
export async function findBoxes(file) {
  const W = 400;
  const { data, info } = await sharp(file).flatten({ background: '#fff' }).greyscale().resize({ width: W }).raw().toBuffer({ resolveWithObject: true });
  return boxesFromGrey(data, info.width, info.height);
}

/** Pure part of findBoxes (testable without sharp): greyscale pixels -> drawing boxes. */
export function boxesFromGrey(data, w, h) {
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ink[i] = data[i] < 170 ? 1 : 0;
  // smear: a pixel is "on" if any ink within R px (box filter via integral image)
  const R = 5, S = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += ink[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; }
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), x1 = Math.min(w, x + R + 1), y1 = Math.min(h, y + R + 1);
    on[y * w + x] = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0] > 3 ? 1 : 0;
  }
  const seen = new Uint8Array(w * h), boxes = [];
  for (let i = 0; i < w * h; i++) {
    if (!on[i] || seen[i]) continue;
    let minX = w, minY = h, maxX = 0, maxY = 0, n = 0; const st = [i]; seen[i] = 1;
    while (st.length) {
      const j = st.pop(), x = j % w, y = (j / w) | 0; n++;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < w * h && on[k] && !seen[k] && Math.abs((k % w) - x) <= 1) { seen[k] = 1; st.push(k); }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (bw < w * 0.3 || bh < h * 0.06 || bw > w * 0.98 && bh > h * 0.6) continue; // text lines, specks, whole-page frames
    const ar = bw / bh;
    if (ar < 1.5 || ar > 6) continue; // a side view is wide
    boxes.push([minX / w, minY / h, bw / w, bh / h].map((v) => Math.round(v * 1000) / 1000));
  }
  return boxes.sort((a, b) => a[1] - b[1]).slice(0, 6);
}

if (MODE === 'find') {
  const { guides } = await loadGuides();
  const byKey = new Map();
  for (const g of guides) if (g.docType === 'rescue_sheet' && g.images && !byKey.has(photoKey(g))) byKey.set(photoKey(g), g);
  console.log(`${byKey.size} vehicles with a rescue sheet. Finding the drawings on page 1 (free, no AI)…`);
  const cands = {};
  let i = 0;
  for (const [k, g] of byKey) {
    i++;
    try {
      const file = await pageOf(g);
      if (!file) continue;
      const meta = await sharp(file).metadata();
      cands[k] = { label: `${g.make} ${g.model}${g.years ? ' · ' + g.years : ''}`, page: file.replace(/^out\//, ''), w: meta.width, h: meta.height, boxes: await findBoxes(file) };
    } catch (e) { console.log(`  ${g.make} ${g.model}: ${String(e.message).slice(0, 80)}`); }
    if (i % 25 === 0) console.log(`${i}/${byKey.size}`);
  }
  writeFileSync('out/sideview-candidates.json', JSON.stringify(cands, null, 1));
  const rows = Object.entries(cands).sort((a, b) => Number(!!approved[a[0]]) - Number(!!approved[b[0]]) || a[1].label.localeCompare(b[1].label));
  writeFileSync('out/sideview-review.html', `<!doctype html><meta charset="utf-8"><title>Vehicle pictures — side views</title>
<style>body{font:15px system-ui;background:#111;color:#eee;margin:16px}#bar{position:sticky;top:0;background:#111;padding:10px 0;z-index:5}
.v{display:inline-block;vertical-align:top;width:440px;margin:0 14px 22px 0}.v h3{font-size:15px;margin:0 0 6px}
.pg{position:relative;width:420px;background:#fff;cursor:crosshair;user-select:none}.pg img{width:100%;display:block}
.b{position:absolute;border:3px dashed #888;cursor:pointer}.b.on{border:4px solid #2ecc40;background:rgba(46,204,64,.08)}
.no{margin-top:6px;padding:6px 10px;border:2px solid #666;border-radius:6px;display:inline-block;cursor:pointer}.no.on{border-color:#ff6b5e;color:#ff6b5e}
.prev{height:70px;margin-top:6px;background:#fff;display:block}</style>
<div id="bar"><button onclick="save()">Save approvals</button> <span id="n"></span> — green box = the picture crews will see. Click another box, or drag on the page to draw one. Only the SIDE view.</div><div id="l"></div>
<script>const G=${JSON.stringify(Object.fromEntries(rows))},A=${JSON.stringify(approved)},l=document.getElementById('l');
const n=()=>document.getElementById('n').textContent=Object.keys(G).filter(k=>A[k]).length+' of '+Object.keys(G).length+' decided';
for(const [k,d] of Object.entries(G)){
  const v=document.createElement('div');v.className='v';v.innerHTML='<h3></h3>';v.firstChild.textContent=d.label;l.appendChild(v);
  const pg=document.createElement('div');pg.className='pg';pg.innerHTML='<img loading="lazy" src="'+d.page+'">';v.appendChild(pg);
  const no=document.createElement('div');no.className='no';no.textContent='No good drawing';v.appendChild(no);
  const cv=document.createElement('canvas');cv.className='prev';v.appendChild(cv);
  const els=[];
  const draw=()=>{const b=A[k];if(!Array.isArray(b)){cv.style.display='none';return;}cv.style.display='block';const im=pg.querySelector('img');if(!im.complete){im.onload=draw;return;}
    const sx=b[0]*im.naturalWidth,sy=b[1]*im.naturalHeight,sw=b[2]*im.naturalWidth,sh=b[3]*im.naturalHeight;cv.height=140;cv.width=Math.round(140*sw/sh);cv.getContext('2d').drawImage(im,sx,sy,sw,sh,0,0,cv.width,cv.height);};
  const pick=(b)=>{A[k]=b;els.forEach(e=>e.classList.toggle('on',Array.isArray(b)&&e._b.join()===b.join()));no.classList.toggle('on',b==='none');n();draw();};
  const box=(b)=>{const e=document.createElement('div');e.className='b';e._b=b;e.style.cssText='left:'+b[0]*100+'%;top:'+b[1]*100+'%;width:'+b[2]*100+'%;height:'+b[3]*100+'%';e.onmousedown=ev=>ev.stopPropagation();e.onclick=()=>pick(b);pg.appendChild(e);els.push(e);return e;};
  d.boxes.forEach(box);
  no.onclick=()=>pick('none');
  let s=null;pg.onmousedown=ev=>{const r=pg.getBoundingClientRect();s=[(ev.clientX-r.left)/r.width,(ev.clientY-r.top)/r.height];ev.preventDefault();};
  pg.onmouseup=ev=>{if(!s)return;const r=pg.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width,y=(ev.clientY-r.top)/r.height;const b=[Math.min(s[0],x),Math.min(s[1],y),Math.abs(x-s[0]),Math.abs(y-s[1])].map(v=>Math.round(v*1000)/1000);s=null;if(b[2]<0.05||b[3]<0.03)return;box(b);pick(b);};
  if(A[k]){if(Array.isArray(A[k])&&!d.boxes.some(b=>b.join()===A[k].join()))box(A[k]);pick(A[k]);}else if(d.boxes.length)pick(d.boxes[0]);else{A[k]=undefined;n();}
  if(!A[k])delete A[k];
}
n();function save(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(A,null,1)]));a.download='sideview-approved.json';a.click();}</script>`);
  const none = Object.values(cands).filter((d) => !d.boxes.length).length;
  console.log(`\n${Object.keys(cands).length} sheets. ${none} had no drawing found (draw a box by hand or mark "No good drawing").\nOpen out\\sideview-review.html, check each, Save approvals, move sideview-approved.json into out\\, then npm run sideview:build.`);
} else if (MODE === 'build') {
  const cands = JSON.parse(readFileSync('out/sideview-candidates.json', 'utf8'));
  mkdirSync('out/sideviews', { recursive: true });
  const out = {};
  let skipped = 0;
  for (const [k, b] of Object.entries(approved)) {
    const d = cands[k];
    if (!Array.isArray(b) || !d) { skipped++; continue; }
    const pad = 0.012;
    const left = Math.max(0, Math.round((b[0] - pad) * d.w)), top = Math.max(0, Math.round((b[1] - pad) * d.h));
    const width = Math.min(d.w - left, Math.round((b[2] + 2 * pad) * d.w)), height = Math.min(d.h - top, Math.round((b[3] + 2 * pad) * d.h));
    const buf = await sharp(`out/${d.page}`).flatten({ background: '#fff' }).extract({ left, top, width, height })
      .resize({ width: 900, withoutEnlargement: true }).webp({ quality: 80, effort: 6 }).toBuffer();
    const meta = await sharp(buf).metadata();
    const file = `sideviews/${createHash('sha256').update(buf).digest('hex').slice(0, 32)}.webp`;
    writeFileSync(`out/${file}`, buf);
    out[k] = { file, w: meta.width, h: meta.height, bytes: buf.length, credit: `${d.label.split(' · ')[0].split(' ')[0]} rescue sheet drawing`, license: 'Manufacturer rescue sheet', kind: 'drawing' };
  }
  writeFileSync('out/sideviews.json', JSON.stringify({ sideviews: out }, null, 1));
  console.log(`${Object.keys(out).length} side views cropped into out\\sideviews\\ (${skipped} marked no good / undecided). Next: npm run publish:extras`);
} else if (MODE !== null) {
  console.log('Usage: npm run sideview:find | npm run sideview:build');
}
