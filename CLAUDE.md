# FULLCHARGE — notes for AI agents

FULLCHARGE (tagline **ERG · EV · BESS**, with the dots) is an iPad-first, iPhone-too app for firefighters and other responders at
EV and home-battery (BESS) incidents. Its one job: identify the vehicle fast and show where to cut / how to disable it,
then share the scene with the zone. Expo / React Native, expo-router, Supabase, Gemini for photo ID.

Never mention EVR or other competitor apps anywhere in the app.

## Who uses it, and the rule that follows

Used on scene and in the rig: time matters, gloves, adrenaline, poor light, fading vision and dexterity, older non-techie
firefighters as well as techie ones. So:

- Big, bold, few steps. Pictures (the manufacturer's own drawings) over text. No long checklists to read on scene.
- Little text up front; detail one tap away (tabs, "More").
- Forgiving: hard to tap the wrong thing, easy to undo, typo-tolerant search.
- Everything works offline unless it truly can't (then say so plainly).
- It is a guide, not the end-all: show only what traces to the ERG or the manufacturer, and keep "verify on scene" visible.

## Design Guidelines

When implementing the UI these are the general guidelines to follow:

1. Primary action is red button
2. Secondary actions is yellow button
2a. Secondary action alternative is black button with red/yellow icon
3. Tertiary (all other buttons) are white or black
4. When designing for tablets (iPad), display items in two columns, left + right (see Layout)

Every screen has **one main thing to do**. Colour tells the user what to tap first, so keep it the same everywhere —
START NEW → Camera → Take photo taught users that **red = tap this next**.

| Level | Look | `Btn` / `BigNav` | How many |
|---|---|---|---|
| **1. Primary** | Filled **red** (`C.red`), white text, usually `big` | `tone="red"` | **Exactly one per screen.** The action the screen exists for. |
| **2. Secondary** | Filled **yellow** (`C.hazmat`), black text | `tone="hazmat"` | One or two |
| **2a. Secondary (alternative)** | **Black** button with a **red or yellow icon** | `tone="neutral" accent="red"` or `accent="yellow"` | When a yellow fill would compete with the primary, or there are several secondaries |
| **3. Tertiary** | **Black** (dark fill) or **white** outline, white text | `tone="neutral"` / `tone="outline"` | Everything else |

Rules:

- **Never two red buttons on one screen.** If two things feel primary, pick the one most people need first; demote the other.
- **Red is not "danger".** Warnings are banners you read (`Notice tone="warn"`), not buttons. Don't use a red fill for
  information, alerts or labels.
- **Destructive actions** (End incident, Delete, Leave zone) are **tertiary** (`tone="danger"` = black with red text/edge) and
  always ask to confirm. They must never look like the go button. Keep the "End this incident?" question.
- Primary goes where the eye lands first: top of the action area on phone; on iPad, top of the right-hand column.
- Size follows level: primary `big` (`TARGET.xl`), secondary `md`, tertiary `md` or `sm`. Never go below `TARGET.sm`.
- Bolder is better on scene: big buttons and big reading fields on every page, not just the new ones.
- Disabled buttons keep their place and say why (`reason`).
- When you add or change a screen, state its primary action in the PR description.

Typical primaries: Home → START NEW · Start new → Camera · Camera → Take photo · Match → Yes, this is it ·
Vehicle page → Open the cut sheet (Share to zone is secondary) · Command view → Share to zone (until shared) ·
Setup step → Continue · Acknowledgment → I agree.

This section is the design system. When the owner asks to "update the design guidelines", edit it here.

## Colour meanings outside buttons

- `C.red` fill: primary action only. `C.redText`: recall / danger text and destructive-button text.
- `C.hazmat` yellow: secondary buttons, hazard banners, the flashing cut-loop marker, zone alerts.
- `C.green`: verified, works offline, signal good.
- Map zone colours appear only on the map and its legend, always with a line style too.

## Layout

- Must work in portrait and landscape. **iPad is the main device** (the PCR iPad that stays on the rig).
- On iPad landscape use side-by-side layouts: picture/map on the left, tabs/controls on the right
  (vehicle page: rescue sheet | tabs; search: brands | models; zones: map | controls; command view: map | cut sheet).
  On phone, stack them.
- Text: body ≥ 17 pt, nothing on scene smaller than 15 pt. Contrast as in `src/theme.ts`.
- Animations: short, on the native driver, and off when iOS Reduce Motion is on.

## Data and safety

- The owner (Vince) approves all safety data. Agents may fetch and prepare updates, never publish them unapproved.
- Show the correct ERG guide when it isn't plain Guide 147 (hydrogen, NiMH hybrids…).
- Store no patient information and no names. Shared scenes and check-ins are deleted within 24 hours.
- Personal phones never show a unit on shared scenes — only an anonymous per-department count ("Vista 2").
- Scene check-ins are not dispatch / Tablet Command data; never word them as if they were.
- Hazmat is requested per scene, never given the whole zone: an officer on a shared scene taps Send to hazmat (worded "send", never "request", so it isn't mistaken for dispatch) and
  picks a hazmat team (a department whose chief turned on "We're a hazmat team"). The team gets an alert and sees that
  scene until it ends. It is not dispatch — always say "still request through dispatch".
- Preplans (target hazards, charging sites, BESS) are the chief's own words and marks: never AI-written or AI-edited.
  Drafts never show on scene; any edit to an approved preplan sends it back to draft until a chief approves it again.
  Contacts are roles ("Control room 24/7"), not personal names.
- Departments own their preplans (department admins = chiefs add / approve). Approved preplans go to the department's
  devices and to every zone the department is in. Crews join their department with its code (Settings → Department);
  a department joins zones with the zone's invite code (Admin). Own department: photos + PDFs saved ahead; other
  departments in my zones: photos ahead, PDFs when opened (`wantedMedia` in `src/lib/preplans-core.ts`).

## Testing

Every change keeps the tests green, and new work comes with tests.

- **Unit tests** — `npm test` (Node's built-in test runner, `scripts/logic.test.ts`). Runs before every TestFlight build;
  a failure stops the build.
  - Keep logic out of screens: put it in plain `src/lib/*-core.ts` / helper files that don't import React Native,
    so it can be tested without a phone.
  - Any change to matching, VIN decoding, ERG guide choice, zones, navigation helpers or other logic adds or updates a test.
  - A bug fix comes with a test that would have caught it.
- **Accessibility tests** — `scripts/a11y.test.ts` (part of `npm test`): WCAG 2.2 AA colour contrast for the theme and
  preplan pin colours, no `fontSize` below 15, and no `adjustsFontSizeToFit` text that can shrink below 15
  (set `minimumFontScale` so size × scale ≥ 15). A new colour pair or text style that fails here gets fixed, not skipped.
- **Storybook + Chromatic** — visual (pixel) tests.
  - Every shared UI component in `src/components/` has a story in a `*.stories.tsx` file next to it, covering its
    states (each button level, disabled, long text, phone and iPad widths).
  - Chromatic snapshots every story at 390 px (iPhone) and 1180 px (iPad landscape) on each pull request.
    Changes show up for review in Chromatic; only accept them if they are intended.
  - New or restyled screens: add a story for the pieces they're built from, so the design system stays visible in one place.
  - `src/components/ui.stories.tsx` → "Design system / Button hierarchy" is the living version of the Design Guidelines.
- Run locally: `npm test`, `npm run storybook`.

## Builds

- The Expo free plan allows 15 iOS builds a month. Don't trigger a TestFlight build for a tiny change — batch it into the
  next real update, and say so.
- TestFlight builds run from GitHub (Actions → "TestFlight build"); the owner tests on TestFlight, not Expo Go.
