// FULLCHARGE Admin — the computer version of Menu → Admin. Same Supabase project, same sign-in, same rules
// (the database checks every change: only zone admins can add, edit or approve). No build step: plain modules.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { OPEN_ZONE_ID, PDF_MAX_BYTES, PHOTO_MAX_W, PHOTO_QUALITY, PREPLAN_KINDS, SPOT_KINDS, markLevelForZoom } from './kinds.js';

const cfg = window.FC_CONFIG || {};
const app = document.getElementById('app');
const who = document.getElementById('who');
const BUCKET = 'preplan-media';

// ---------- tiny DOM helper: h('div.card', {onclick}, ...children). Text is always set as text (never HTML). ----------
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
/** Safe append: flattens lists and skips null / false (plain el.append would print them as text). */
const add = (el, ...kids) => { for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c)); return el; };
const spotKind = (k) => SPOT_KINDS.find((s) => s.key === k) || SPOT_KINDS[SPOT_KINDS.length - 1];
const newId = () => Math.random().toString(36).slice(2, 10);
const size = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const errText = (e) => (e && e.message ? e.message.replace(/^.*?: /, '') : 'Something went wrong — try again.');

if (!cfg.url || !cfg.key) {
  add(clear(app), h('div.notice.err', {}, 'This page is missing its config (config.js). See admin-web/README.md.'));
  throw new Error('no config');
}
const sb = createClient(cfg.url, cfg.key);

// ---------- state ----------
// scope = what I'm managing: a department ({ kind: 'dept' }) or a zone ({ kind: 'zone' }).
const S = { user: null, depts: [], zones: [], scope: null, tab: 'preplans', preplans: [], sel: null, filter: 'all', msg: '' };

// ---------- sign in (email code, same as the app) ----------
async function start() {
  const { data } = await sb.auth.getSession();
  S.user = data.session?.user ?? null;
  sb.auth.onAuthStateChange((_e, s) => { const was = S.user?.id; S.user = s?.user ?? null; if (was !== S.user?.id) boot(); });
  boot();
}

function renderWho() {
  clear(who);
  if (S.user) add(who, h('span.muted', {}, S.user.email, ' '), h('button.outline.small', { onclick: () => sb.auth.signOut() }, 'Sign out'));
}

function signIn() {
  let email = '', sent = false, busy = false;
  // One request at a time — a double tap used to send two sign-ups and show "Database error saving new user".
  const once = (f) => async (e) => { if (busy) return; busy = true; e.target.disabled = true; try { await f(); } finally { busy = false; e.target.disabled = false; } };
  const box = h('div.card', { style: 'max-width:520px' });
  const draw = (m = '') => {
    add(clear(box), 
      h('h1', {}, 'Admin sign-in'),
      h('p.muted', {}, 'For department and zone chiefs. Use the same email you sign in with in the app.'),
      h('label', { for: 'em' }, 'Email'),
      h('input', { id: 'em', type: 'email', value: email, autocomplete: 'email', oninput: (e) => { email = e.target.value; } }),
      ...(sent ? [h('label', { for: 'cd' }, 'Code from the email'), h('input', { id: 'cd', inputmode: 'numeric', maxlength: 8, autocomplete: 'one-time-code' })] : []),
      h('div', { style: 'margin-top:14px' }, sent
        ? h('button.primary', { onclick: once(async () => {
            const code = (box.querySelector('#cd')?.value || '').replace(/\D/g, '');
            if (code.length < 6) return draw('Type the code from the email (6–8 digits).');
            const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code, type: 'email' });
            if (error) draw(errText(error));
          }) }, 'Sign in')
        : h('button.primary', { onclick: once(async () => {
            if (!email.includes('@')) return draw('Type your email first.');
            const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
            if (error) return draw(errText(error));
            sent = true; draw('Code sent — check your email.');
          }) }, 'Email me a code')),
      sent ? h('button.outline.small', { style: 'margin-top:10px', onclick: () => { sent = false; draw(); } }, 'Use a different email / send a new code') : null,
      m ? h('p', { class: m.startsWith('Code sent') ? 'muted' : 'notice err' }, m) : null,
    );
  };
  draw();
  add(clear(app), box);
}

// ---------- departments and zones I'm in, and which I admin ----------
async function loadZones() {
  const zones = [];
  let depts = [];
  if (S.user) {
    const { data, error } = await sb.from('zone_members').select('is_admin, zone_groups(id, name, invite_code)').eq('user_id', S.user.id);
    if (error) throw error;
    for (const r of data || []) {
      const g = Array.isArray(r.zone_groups) ? r.zone_groups[0] : r.zone_groups;
      if (g && g.id !== OPEN_ZONE_ID) zones.push({ ...g, is_admin: !!r.is_admin });
    }
    const d = await sb.rpc('my_departments');
    if (d.error) throw d.error;
    depts = d.data || [];
  }
  zones.push({ id: OPEN_ZONE_ID, name: 'Beta test zone (open)', invite_code: '', is_admin: true });
  S.zones = zones; S.depts = depts;
  const scopes = allScopes();
  const keep = S.scope && scopes.find((x) => x.kind === S.scope.kind && x.id === S.scope.id);
  S.scope = keep || scopes.find((x) => x.is_admin) || scopes[0];
}
const allScopes = () => [
  ...S.depts.map((d) => ({ ...d, kind: 'dept' })),
  ...S.zones.map((z) => ({ ...z, kind: 'zone' })),
];

async function boot() {
  renderWho();
  if (!S.user) return signIn();
  try { await loadZones(); } catch (e) { add(clear(app), h('div.notice.err', {}, errText(e))); return; }
  render();
}

function render() {
  const scopes = allScopes();
  const opt = (kind, x) => { const o = h('option', { value: `${kind}:${x.id}` }, `${x.name}${x.is_admin ? '' : ' (not admin)'}`); if (S.scope.kind === kind && S.scope.id === x.id) o.selected = true; return o; };
  const sel = h('select', { onchange: (e) => { const [k, id] = e.target.value.split(':'); S.scope = scopes.find((x) => x.kind === k && x.id === id); S.sel = null; S.tab = 'preplans'; render(); } },
    S.depts.length ? h('optgroup', { label: 'Departments' }, ...S.depts.map((d) => opt('dept', d))) : null,
    h('optgroup', { label: 'Zones' }, ...S.zones.map((z) => opt('zone', z))));
  const tab = (k, label) => h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; render(); } }, label);
  const isDept = S.scope.kind === 'dept';
  const openZone = !isDept && S.scope.id === OPEN_ZONE_ID;
  if (!isDept && !openZone && ['preplans', 'code'].includes(S.tab)) S.tab = 'invite';
  if (isDept && ['invite', 'zdepts'].includes(S.tab)) S.tab = 'preplans';
  const tabs = isDept ? [tab('preplans', 'Preplans'), tab('code', 'Code & zones'), tab('members', 'Members')]
    : openZone ? [tab('preplans', 'Preplans (beta test)')] : [tab('invite', 'Invite code & name'), tab('zdepts', 'Departments'), tab('members', 'Members')];
  const body = h('div');
  add(clear(app), 
    h('div.row', {}, h('h1.grow', {}, 'Admin'), h('div', { style: 'min-width:320px' }, h('label', {}, 'Department or zone'), sel)),
    !S.depts.length ? newDept() : null,
    !S.scope.is_admin ? h('div.notice', {}, "You're a member but not an admin here. An admin can make you one.") : null,
    h('div.tabs', {}, ...tabs),
    body,
  );
  if (S.tab === 'preplans') preplans(body);
  else if (S.tab === 'code') deptCode(body);
  else if (S.tab === 'members') (isDept ? deptMembers : members)(body);
  else if (S.tab === 'zdepts') zoneDepts(body);
  else invite(body);
}

/** No department yet: start one (you become admin) or join yours with its code. */
function newDept() {
  const name = h('input', { placeholder: 'e.g. Vista Fire' });
  const code = h('input', { placeholder: '6-letter code', maxlength: 6 });
  return h('div.card', { style: 'margin-bottom:16px' },
    h('h3', {}, 'Your department'),
    h('p.muted', {}, 'A department owns its preplans. They go to its people and to every zone it joins.'),
    h('div.row', {}, h('div.grow', {}, h('label', {}, 'Start a department'), name),
      h('button.primary', { style: 'align-self:end', onclick: async () => {
        const { error } = await sb.rpc('create_department', { p_name: name.value }); if (error) return alert(errText(error));
        await loadZones(); S.scope = allScopes().find((x) => x.kind === 'dept') || S.scope; render();
      } }, 'Start department')),
    h('div.row', {}, h('div.grow', {}, h('label', {}, 'Or join yours'), code),
      h('button.outline', { style: 'align-self:end', onclick: async () => {
        const { error } = await sb.rpc('join_department', { p_code: code.value }); if (error) return alert(errText(error));
        await loadZones(); render();
      } }, 'Join')));
}

// ---------- Preplans ----------
async function preplans(body) {
  const q = sb.from('preplans').select('*').order('name');
  const { data, error } = await (S.scope.kind === 'dept' ? q.eq('department_id', S.scope.id) : q.eq('group_id', S.scope.id));
  if (error) return add(body, h('div.notice.err', {}, errText(error)));
  S.preplans = data || [];
  const drafts = S.preplans.filter((p) => p.status === 'draft').length;
  const list = h('div.list');
  const shown = S.preplans.filter((p) => S.filter === 'all' || p.status === 'draft');
  for (const p of shown) add(list, h('button.item', { class: `item ${S.sel && S.sel.id === p.id ? 'sel' : ''}`, onclick: () => { S.sel = JSON.parse(JSON.stringify(p)); render(); } },
    p.name, p.status === 'draft' ? h('span.pill.draft', {}, 'Draft') : h('span.pill.ok', {}, 'Approved'), h('div.muted', {}, p.address || '')));
  if (!shown.length) add(list, h('p.muted', {}, S.filter === 'all' ? 'No preplans in this zone yet.' : 'Nothing waiting for approval.'));
  const left = h('div', {},
    S.scope.is_admin ? h('button.primary', { style: 'width:100%;margin-bottom:12px', onclick: () => { S.sel = blank(); render(); } }, '+ Add a preplan') : null,
    h('div.chips', { style: 'margin-bottom:10px' },
      h('button', { class: S.filter === 'all' ? 'on' : '', onclick: () => { S.filter = 'all'; render(); } }, `All ${S.preplans.length}`),
      h('button', { class: S.filter === 'drafts' ? 'on' : '', onclick: () => { S.filter = 'drafts'; render(); } }, `Waiting for approval ${drafts}`)),
    list);
  const right = h('div');
  add(body, h('div.split', {}, left, right));
  if (S.sel) editor(right); else add(right, h('div.card', {}, h('p.muted', {}, 'Pick a preplan on the left, or add one. Preplans show on the map and in command view once a chief approves them.')));
}

function blank() {
  const dept = S.scope.kind === 'dept';
  return { id: null, department_id: dept ? S.scope.id : null, group_id: dept ? null : S.scope.id, kind: 'target_hazard', name: '', address: '', lat: null, lng: null, notes: '', spots: [], contacts: [], docs: [], status: 'draft' };
}

function check(p) {
  const out = [];
  if ((p.name || '').trim().length < 2) out.push('Give it a name.');
  if (p.lat == null || p.lng == null) out.push('Put the site on the map (click "The site", then click the map).');
  p.spots.forEach((s, i) => { if (!s.label.trim()) out.push(`Spot ${i + 1} needs a label.`); });
  p.contacts.forEach((c, i) => {
    if (!c.label.trim()) out.push(`Contact ${i + 1} needs a label.`);
    if (c.phone.replace(/\D/g, '').length < 3) out.push(`Contact ${i + 1}: phone number doesn't look right.`);
  });
  if (p.notes.length > 4000) out.push('Notes are too long (4,000 characters max).');
  return out;
}

/** Save the draft; returns the saved row (and keeps editing it). */
async function saveDraft(p) {
  const bad = check(p);
  if (bad.length) throw new Error(bad.join(' '));
  const row = { department_id: p.department_id || null, group_id: p.department_id ? null : p.group_id, kind: p.kind, name: p.name.trim(), address: (p.address || '').trim(), lat: p.lat, lng: p.lng,
    notes: p.notes, spots: p.spots, contacts: p.contacts.map((c) => ({ label: c.label.trim(), phone: c.phone.trim() })), docs: p.docs || [] };
  const q = p.id
    ? sb.from('preplans').update({ ...row, status: 'draft' }).eq('id', p.id).select('*').single()
    : sb.from('preplans').insert({ ...row, created_by: S.user?.id ?? null }).select('*').single();
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

let map = null;
function editor(right) {
  const p = S.sel;
  const can = S.scope.is_admin;
  let mode = p.lat == null ? 'site' : 'elec_shutoff';
  const say = h('div');
  const msg = (t, err) => { add(clear(say), h(err ? 'div.notice.err' : 'div.notice', {}, t)); };

  // ----- map (satellite + labels) -----
  const mapEl = h('div', { id: 'map' });
  const hint = h('div.hint');
  const modeChips = h('div.chips.kinds'); // one swipeable row on phones
  const drawChips = () => {
    add(clear(modeChips), 
      h('button', { class: mode === 'site' ? 'on' : '', onclick: () => { mode = 'site'; drawChips(); } }, p.lat == null ? 'The site' : 'Move the site pin'),
      ...SPOT_KINDS.map((k) => h('button', { class: mode === k.key ? 'on' : '', onclick: () => { mode = k.key; drawChips(); } }, k.short === k.label ? k.label : `${k.short} · ${k.label}`)));
    hint.textContent = mode === 'site' ? 'Click the map where the site is' : `Click the map to drop: ${spotKind(mode).label}`;
  };
  drawChips();

  const spotsBox = h('div');
  const contactsBox = h('div');
  const docsBox = h('div');

  // ----- form -----
  const kindSel = h('select', { onchange: (e) => { p.kind = e.target.value; } },
    ...PREPLAN_KINDS.map((k) => { const o = h('option', { value: k.key }, k.label); if (k.key === p.kind) o.selected = true; return o; }));
  const form = h('div', {},
    h('div.row', {}, h('h2.grow', { style: 'margin:0' }, p.id ? p.name || 'Preplan' : 'New preplan'),
      p.id ? (p.status === 'draft' ? h('span.pill.draft', {}, 'Draft — not shown on scene') : h('span.pill.ok', {}, 'Approved')) : null),
    h('label', {}, 'Name'), h('input', { value: p.name, placeholder: 'e.g. SDG&E Melrose', oninput: (e) => { p.name = e.target.value; } }),
    h('label', {}, 'Kind'), kindSel,
    h('label', {}, 'Address (optional)'), h('input', { value: p.address, placeholder: 'Street, city', oninput: (e) => { p.address = e.target.value; } }),
    h('h2', {}, 'Spots'), h('p.muted', {}, 'Pick a kind above the map, then click the map. Drag a pin to fine-tune. Add the photo your crew took of each one.'), spotsBox,
    h('h2', {}, 'Contacts'), h('p.muted', {}, "Roles, not personal names — e.g. 'Control room 24/7'."), contactsBox,
    h('button.outline', { onclick: () => { p.contacts.push({ label: '', phone: '' }); drawContacts(); } }, '+ Add a contact'),
    h('h2', {}, 'Notes'), h('p.muted', {}, 'What crews need on arrival. Your words — shown in the app as written.'),
    h('textarea', { value: p.notes, maxlength: 4000, oninput: (e) => { p.notes = e.target.value; } }),
    h('h2', {}, 'PDFs'), h('p.muted', {}, `Your existing preplan or site plan (up to 6, ${size(PDF_MAX_BYTES)} each). Opened on the iPad when needed, not stored ahead.`), docsBox,
    say,
    can ? h('div.row', { style: 'margin-top:16px' },
      h('button.primary', { onclick: async () => {
        try { const saved = await saveDraft(p); S.sel = saved; msg('Saved as a draft. It shows on scene once a chief approves it.'); render(); } catch (e) { msg(errText(e), true); }
      } }, 'Save draft'),
      p.id && p.status === 'draft' ? h('button.secondary', { onclick: async () => {
        if (!confirm(`Approve "${p.name}"? It will show on the map and in command view for your department and every zone it's in.`)) return;
        try { const saved = await saveDraft(p); const { error } = await sb.from('preplans').update({ status: 'approved' }).eq('id', saved.id); if (error) throw error;
          S.sel = null; render(); } catch (e) { msg(errText(e), true); }
      } }, 'Save & approve') : null,
      p.id ? h('button.danger', { onclick: async () => {
        if (!confirm(`Delete "${p.name}"? It comes off every device in the zone.`)) return;
        const paths = [...p.spots.filter((s) => s.photo).map((s) => s.photo.path), ...(p.docs || []).map((d) => d.path)];
        if (paths.length) await sb.storage.from(BUCKET).remove(paths); // files first: storage access follows the preplan row
        const { error } = await sb.from('preplans').delete().eq('id', p.id);
        if (error) return msg(errText(error), true);
        S.sel = null; render();
      } }, 'Delete') : null,
    ) : h('div.notice', {}, 'View only — zone admins can edit.'),
  );

  // On a phone at the site: drop the chosen kind where you're standing (GPS), then add its photo.
  const gpsLine = h('div.muted');
  const markHere = can ? h('button.secondary', { style: 'width:100%;margin:8px 0', onclick: (e) => {
    if (!navigator.geolocation) return msg('This browser has no location. Click the map instead.', true);
    const b = e.target; b.disabled = true; gpsLine.textContent = 'Getting a GPS fix — hold still…';
    navigator.geolocation.getCurrentPosition((pos) => {
      b.disabled = false;
      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      gpsLine.textContent = `Marked · GPS ±${Math.round(accuracy * 3.28084)} ft${accuracy > 15 ? ' — drag the pin if it is off' : ''}`;
      map.setView([lat, lng], Math.max(map.getZoom(), 18));
      if (mode === 'site' || p.lat == null) { p.lat = lat; p.lng = lng; mode = 'elec_shutoff'; drawChips(); drawPins(); return; }
      const sp = { id: newId(), kind: mode, label: spotKind(mode).label, lat, lng };
      p.spots.push(sp); drawPins(); drawSpots();
      const el = spotsBox.querySelector(`[data-spot="${sp.id}"]`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('new'); }
      msg(`${spotKind(sp.kind).label} marked. Tap "Add photo" on it to take its picture.`);
    }, (err) => { b.disabled = false; gpsLine.textContent = err.code === 1 ? 'Location is blocked for this site — allow it in the browser, or click the map.' : 'No GPS fix — step outside or click the map.'; },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  } }, "📍 Mark where I'm standing") : null;
  add(right, h('div.editor', {}, h('div', {}, modeChips, hint, markHere, gpsLine, mapEl), form));

  // Leaflet map
  if (map) { map.remove(); map = null; }
  const center = p.lat != null ? [p.lat, p.lng] : [33.2, -117.24];
  map = L.map(mapEl, { zoomControl: true }).setView(center, p.lat != null ? 18 : 12);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagery © Esri' }).addTo(map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19 }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const drawPins = () => {
    layer.clearLayers();
    const level = markLevelForZoom(map.getZoom()); // zoomed out: one P per site; block level: dots; close: words
    const icon = (el) => L.divIcon({ className: '', html: h('div.pinwrap', {}, el, h('div.stem')), iconSize: null });
    if (p.lat != null && level === 'site') { L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: h('div.sitedot', {}, 'P'), iconSize: null }), title: p.name || 'Site' }).addTo(layer); return; }
    if (p.lat != null) L.marker([p.lat, p.lng], { draggable: can, icon: icon(h('span.sitepin', {}, `PREPLAN ${p.name || ''}`)), title: 'Site — drag to move' })
      .on('dragend', (e) => { const ll = e.target.getLatLng(); p.lat = ll.lat; p.lng = ll.lng; }).addTo(layer);
    for (const s of p.spots) {
      const k = spotKind(s.kind);
      if (level === 'dots') { L.circleMarker([s.lat, s.lng], { radius: 6, color: '#000', weight: 2, fillColor: k.color, fillOpacity: 1 }).bindTooltip(`${k.short} · ${s.label}`).addTo(layer); continue; }
      const tag = h('span.pin', { style: `color:${k.color};border-color:${k.color}` }, k.short, s.photo ? ' 📷' : '');
      const wrap = icon(tag);
      L.marker([s.lat, s.lng], { draggable: can, icon: wrap, title: `${s.label} — drag to move` })
        .on('dragend', (e) => { const ll = e.target.getLatLng(); s.lat = ll.lat; s.lng = ll.lng; }).addTo(layer);
    }
  };
  map.on('click', (e) => {
    if (!can) return;
    if (mode === 'site') { p.lat = e.latlng.lat; p.lng = e.latlng.lng; mode = 'elec_shutoff'; drawChips(); }
    else p.spots.push({ id: newId(), kind: mode, label: spotKind(mode).label, lat: e.latlng.lat, lng: e.latlng.lng });
    drawPins(); drawSpots();
  });
  map.on('zoomend', () => drawPins());
  setTimeout(() => map.invalidateSize(), 50);

  // ----- spots -----
  async function photoUrl(path) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrl(path, 600);
    return data?.signedUrl || '';
  }
  function drawSpots() {
    clear(spotsBox);
    if (!p.spots.length) add(spotsBox, h('p.muted', {}, 'No spots yet.'));
    p.spots.forEach((s, i) => {
      const k = spotKind(s.kind);
      const img = h('img', { alt: `Photo: ${s.label}` });
      if (s.photo) photoUrl(s.photo.path).then((u) => { img.src = u; }); else img.style.display = 'none';
      const file = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try {
          msg('Uploading photo…');
          if (!p.id) { const saved = await saveDraft(p); p.id = saved.id; S.sel.id = saved.id; }
          const blob = await shrink(f);
          const path = `${p.id}/${s.id}-${Date.now().toString(36)}.jpg`;
          const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
          if (error) throw error;
          const old = s.photo;
          s.photo = { path, bytes: blob.size };
          await saveDraft(p);
          if (old) await sb.storage.from(BUCKET).remove([old.path]);
          msg(`Photo saved (${size(blob.size)}).`); drawSpots(); drawPins();
        } catch (er) { msg(errText(er), true); }
      } });
      add(spotsBox, h('div.spot', { 'data-spot': s.id },
        h('div.row', {}, h('span.tagk', { style: `color:${k.color};border-color:${k.color}` }, k.short), h('strong.grow', {}, `${i + 1}. ${k.label}`),
          can ? h('button.danger.small', { onclick: async () => { if (s.photo) await sb.storage.from(BUCKET).remove([s.photo.path]); p.spots.splice(i, 1); if (p.id) await saveDraft(p).catch(() => {}); drawSpots(); drawPins(); } }, 'Remove') : null),
        h('label', {}, 'Label'), h('input', { value: s.label, placeholder: 'e.g. Main disconnect — east wall', oninput: (e) => { s.label = e.target.value; } }),
        h('label', {}, 'Note (optional)'), h('input', { value: s.note || '', placeholder: 'e.g. Key in Knox box', oninput: (e) => { s.note = e.target.value; } }),
        img,
        can ? h('div.row', {}, file, h(s.photo ? 'button.outline.small' : 'button.secondary.small', { onclick: () => file.click() }, s.photo ? '📷 Replace photo' : '📷 Add photo'),
          h('button.outline.small', { onclick: () => map.setView([s.lat, s.lng], 19) }, 'Show on map')) : null));
    });
  }
  // ----- contacts -----
  function drawContacts() {
    clear(contactsBox);
    p.contacts.forEach((c, i) => add(contactsBox, h('div.spot', {},
      h('div.row', {},
        h('div.grow', {}, h('label', {}, 'Who'), h('input', { value: c.label, placeholder: 'e.g. Facility control room 24/7', oninput: (e) => { c.label = e.target.value; } })),
        h('div.grow', {}, h('label', {}, 'Phone'), h('input', { value: c.phone, type: 'tel', placeholder: '(760) 555-0100', oninput: (e) => { c.phone = e.target.value; } }))),
      can ? h('button.danger.small', { style: 'margin-top:8px', onclick: () => { p.contacts.splice(i, 1); drawContacts(); } }, 'Remove') : null)));
  }
  // ----- PDFs -----
  function drawDocs() {
    clear(docsBox);
    const docs = p.docs || (p.docs = []);
    docs.forEach((d, i) => add(docsBox, h('div.spot.row', {},
      h('div.grow', {}, h('label', {}, `PDF ${i + 1} · ${size(d.bytes)}`), h('input', { value: d.label || '', placeholder: 'e.g. Site plan 2025', oninput: (e) => { d.label = e.target.value; } })),
      h('button.outline.small', { onclick: async () => { const u = await photoUrl(d.path); if (u) window.open(u, '_blank', 'noopener'); } }, 'Open'),
      can ? h('button.danger.small', { onclick: async () => { await sb.storage.from(BUCKET).remove([d.path]); docs.splice(i, 1); await saveDraft(p).catch(() => {}); drawDocs(); } }, 'Remove') : null)));
    if (can && docs.length < 6) {
      const file = h('input', { type: 'file', accept: 'application/pdf', style: 'display:none', onchange: async (e) => {
        const f = e.target.files[0]; if (!f) return;
        if (f.type !== 'application/pdf') return msg('That file is not a PDF.', true);
        if (f.size > PDF_MAX_BYTES) return msg(`That PDF is ${size(f.size)} — the limit is ${size(PDF_MAX_BYTES)}. Save it smaller (e.g. "Reduce file size") and try again.`, true);
        try {
          msg('Uploading PDF…');
          if (!p.id) { const saved = await saveDraft(p); p.id = saved.id; S.sel.id = saved.id; }
          const path = `${p.id}/doc-${Date.now().toString(36)}.pdf`;
          const { error } = await sb.storage.from(BUCKET).upload(path, f, { contentType: 'application/pdf' });
          if (error) throw error;
          docs.push({ path, bytes: f.size, label: f.name.replace(/\.pdf$/i, '') });
          await saveDraft(p);
          msg('PDF saved.'); drawDocs();
        } catch (er) { msg(errText(er), true); }
      } });
      add(docsBox, file, h('button.outline', { onclick: () => file.click() }, '+ Add a PDF'));
    }
  }
  drawPins(); drawSpots(); drawContacts(); drawDocs();
}

/** Shrink a photo before upload: max 1280 px wide, JPEG ~55% (about 150–250 KB) — keeps iPads small. */
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, PHOTO_MAX_W / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that photo'))), 'image/jpeg', PHOTO_QUALITY));
}

// ---------- Members ----------
async function members(body) {
  if (!S.scope.is_admin) return add(body, h('p.muted', {}, 'Only zone admins can see the member list.'));
  const { data, error } = await sb.rpc('zone_admin_members', { p_group: S.scope.id });
  if (error) return add(body, h('div.notice.err', {}, errText(error)));
  const admins = data.filter((m) => m.is_admin).length;
  const rpc = async (fn, args) => { const { error: e } = await sb.rpc(fn, args); if (e) alert(errText(e)); render(); };
  add(body, h('p.muted', {}, 'Admins can add and approve preplans and manage this list. A zone always keeps at least one admin.'),
    h('table', {}, h('tr', {}, h('th', {}, 'Unit'), h('th', {}, 'Email'), h('th', {}, 'Joined'), h('th', {}, 'Role'), h('th', {}, '')),
      ...data.map((m) => h('tr', {},
        h('td', {}, m.unit || '—'), h('td', {}, m.email), h('td', {}, new Date(m.joined_at).toLocaleDateString()),
        h('td', {}, m.is_admin ? h('span.pill.ok', {}, 'Admin') : 'Member'),
        h('td', {}, h('div.row', {},
          h('button.outline.small', { disabled: m.is_admin && admins <= 1, title: m.is_admin && admins <= 1 ? 'A zone needs at least one admin' : '',
            onclick: () => rpc('zone_set_admin', { p_group: S.scope.id, p_user: m.user_id, p_admin: !m.is_admin }) }, m.is_admin ? 'Remove admin' : 'Make admin'),
          m.user_id !== S.user.id ? h('button.danger.small', { onclick: () => { if (confirm(`Remove ${m.unit || m.email} from the zone?`)) rpc('zone_remove_member', { p_group: S.scope.id, p_user: m.user_id }); } }, 'Remove') : null))))));
}

// ---------- Invite code & name ----------
function invite(body) {
  if (!S.scope.is_admin) return add(body, h('p.muted', {}, 'Only zone admins can manage the invite code.'));
  const name = h('input', { value: S.scope.name });
  add(body, 
    h('div.card', { style: 'max-width:640px' },
      h('h3', {}, 'Invite code'), h('p.muted', {}, 'In the app: Menu → Zone sharing → Join, then this code.'),
      h('div.code', {}, S.scope.invite_code || '—'),
      h('div.row', {},
        h('button.outline', { onclick: () => navigator.clipboard.writeText(S.scope.invite_code).then(() => alert('Copied')) }, 'Copy code'),
        h('button.danger', { onclick: async () => {
          if (!confirm('Make a new code? The old one stops working. People already in the zone stay in.')) return;
          const { data, error } = await sb.rpc('zone_new_invite', { p_group: S.scope.id });
          if (error) return alert(errText(error));
          S.scope.invite_code = data; render();
        } }, 'New code'))),
    h('div.card', { style: 'max-width:640px;margin-top:16px' },
      h('h3', {}, 'Zone name'), name,
      h('button.outline', { style: 'margin-top:10px', onclick: async () => {
        const { error } = await sb.rpc('zone_rename', { p_group: S.scope.id, p_name: name.value });
        if (error) return alert(errText(error));
        await loadZones(); render();
      } }, 'Save name')));
}

// ---------- Department: code & zones ----------
function deptCode(body) {
  const d = S.scope;
  if (!d.is_admin) return add(body, h('p.muted', {}, 'Only department admins can see the code.'));
  const zc = h('input', { placeholder: "6-letter code from the zone's chief", maxlength: 6 });
  const name = h('input', { value: d.name });
  const rpc = async (fn, args) => { const { error } = await sb.rpc(fn, args); if (error) return alert(errText(error)); await loadZones(); render(); };
  add(body, 
    h('div.card', { style: 'max-width:720px' }, h('h3', {}, 'Department code'),
      h('p.muted', {}, 'Crews join with it in the app: Settings → Department. Rig iPads and personal phones alike.'),
      h('div.code', {}, d.join_code || '—'),
      h('div.row', {},
        h('button.outline', { onclick: () => navigator.clipboard.writeText(d.join_code).then(() => alert('Copied')) }, 'Copy code'),
        h('button.danger', { onclick: () => { if (confirm('Make a new code? The old one stops working. People already in stay in.')) rpc('dept_new_code', { p_department: d.id }); } }, 'New code'))),
    h('div.card', { style: 'max-width:720px;margin-top:16px' }, h('h3', {}, 'Hazmat team'),
      h('p.muted', {}, "Turn on if your department is a hazmat team. Officers on a shared scene can then request you; your people get an alert and see that scene until it ends."),
      h('p', {}, d.is_hazmat ? 'Yes — we take hazmat requests.' : 'No — not a hazmat team.'),
      h('button.outline', { onclick: () => { if (confirm(d.is_hazmat ? 'Stop taking hazmat requests?' : `Show ${d.name} in "Request hazmat" on every shared scene?`)) rpc('dept_set_hazmat', { p_department: d.id, p_hazmat: !d.is_hazmat }); } },
        d.is_hazmat ? 'Stop taking hazmat requests' : "We're a hazmat team")),
    h('div.card', { style: 'max-width:720px;margin-top:16px' }, h('h3', {}, 'Zones'),
      h('p.muted', {}, "Everyone in these zones gets your approved preplans; your people get the zone's scenes and the other departments' preplans."),
      ...(d.zones || []).map((z) => h('div.row', { style: 'margin:6px 0' }, h('strong.grow', {}, z.name),
        h('button.danger.small', { onclick: () => { if (confirm(`Take ${d.name} out of ${z.name}?`)) rpc('department_leave_zone', { p_department: d.id, p_zone: z.id }); } }, 'Leave zone'))),
      !(d.zones || []).length ? h('p.muted', {}, 'Not in a zone yet.') : null,
      h('label', {}, 'Join a zone with its invite code'), zc,
      h('button.outline', { style: 'margin-top:10px', onclick: () => rpc('department_join_zone', { p_department: d.id, p_zone_code: zc.value }) }, 'Put department in this zone')),
    h('div.card', { style: 'max-width:720px;margin-top:16px' }, h('h3', {}, 'Department name'), name,
      h('button.outline', { style: 'margin-top:10px', onclick: () => rpc('dept_rename', { p_department: d.id, p_name: name.value }) }, 'Save name')));
}

// ---------- Department: members ----------
async function deptMembers(body) {
  const d = S.scope;
  if (!d.is_admin) return add(body, h('p.muted', {}, 'Only department admins can see the member list.'));
  const { data, error } = await sb.rpc('dept_admin_members', { p_department: d.id });
  if (error) return add(body, h('div.notice.err', {}, errText(error)));
  const admins = data.filter((m) => m.is_admin).length;
  const rpc = async (fn, args) => { const { error: e } = await sb.rpc(fn, args); if (e) alert(errText(e)); render(); };
  add(body, h('p.muted', {}, 'Admins (chiefs) add and approve preplans and manage the code, zones and this list.'),
    h('table', {}, h('tr', {}, h('th', {}, 'Email'), h('th', {}, 'Joined'), h('th', {}, 'Role'), h('th', {}, '')),
      ...data.map((m) => h('tr', {},
        h('td', {}, m.email), h('td', {}, new Date(m.joined_at).toLocaleDateString()),
        h('td', {}, m.is_admin ? h('span.pill.ok', {}, 'Admin') : 'Member'),
        h('td', {}, h('div.row', {},
          h('button.outline.small', { disabled: m.is_admin && admins <= 1, onclick: () => rpc('dept_set_admin', { p_department: d.id, p_user: m.user_id, p_admin: !m.is_admin }) }, m.is_admin ? 'Remove admin' : 'Make admin'),
          m.user_id !== S.user.id ? h('button.danger.small', { onclick: () => { if (confirm(`Remove ${m.email} from ${d.name}?`)) rpc('dept_remove_member', { p_department: d.id, p_user: m.user_id }); } }, 'Remove') : null))))));
}

// ---------- Zone: departments in it ----------
async function zoneDepts(body) {
  const z = S.scope;
  const { data, error } = await sb.rpc('zone_department_list', { p_zone: z.id });
  if (error) return add(body, h('div.notice.err', {}, errText(error)));
  add(body, h('p.muted', {}, "Department chiefs add their department with this zone's invite code (Admin → Code & zones)."),
    h('table', {}, h('tr', {}, h('th', {}, 'Department'), h('th', {}, '')),
      ...data.map((d) => h('tr', {}, h('td', {}, d.name), h('td', {}, z.is_admin ? h('button.danger.small', { onclick: async () => {
        if (!confirm(`Remove ${d.name} from ${z.name}?`)) return;
        const { error: e } = await sb.rpc('department_leave_zone', { p_department: d.id, p_zone: z.id }); if (e) alert(errText(e)); render();
      } }, 'Remove') : null)))),
    !data.length ? h('p.muted', {}, 'No departments in this zone yet.') : null);
}

start();
