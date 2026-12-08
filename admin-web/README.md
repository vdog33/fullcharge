# FULLCHARGE Admin — computer version

The same Admin as the app (Menu → Admin), in a web browser: preplans (map, spots, photos, contacts, notes, PDFs,
approve), zone members and admin rights, invite code, zone name. Same Supabase project and sign-in; the database
checks every change (zone admins only).

- Live at **https://vdog33.github.io/fullcharge/** once GitHub Pages is on
  (repo Settings → Pages → Source: **GitHub Actions**). Deploys on every push to `main` that touches `admin-web/`,
  or by hand: Actions → "Admin website" → Run workflow.
- No build step: plain HTML + JS modules; Supabase and Leaflet load from jsDelivr.
- Local test: copy `config.example.js` to `config.js`, fill in the URL + publishable key from `eas.json`, then
  `npx serve admin-web` and open the address it prints.
- `kinds.js` must match `src/lib/preplans-core.ts` — `npm test` checks it.
