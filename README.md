# WifeShot

Personal AI photography director (iPhone PWA). Guest first, local storage by default.

## Run
```
npm install
npm run dev        # generates pose diagrams, starts Vite
npm run check      # typecheck + lint + unit tests + build
npm run test:e2e   # Playwright (see docs/testing.md for PW_CHROMIUM_PATH)
npm run test:db    # SQL/RLS tests; needs a running PostgreSQL and TEST_DATABASE_URL (docs/testing.md)
npm run fetch:pose-model   # downloads the MediaPipe pose model into public/models (runs on dev/build; needs internet)
npm run validate:targets   # checks the licensed photo library list against public/targets (docs/target-library.md)
```

## Progress
| Phase | Scope | Status |
|---|---|---|
| 0 | Environment check, architecture, docs | Done |
| 1 | UI, scenes, styles, pose library | Done (see limits below) |
| 2 | Real camera, IndexedDB, PWA behaviour | Implemented, automated tests pass; **not yet verified on a real iPhone** (docs/device-testing.md) |
| 3 | Supabase, anonymous auth, DB, storage | Implemented, automated tests pass; **never run against a real Supabase project** (docs/cloud-setup.md, docs/device-testing.md) |
| 4 | Target photo + live comparison: AI-generated reference per task, on-device pose check, user-triggered AI check/compare | Implemented, automated tests pass; **never run against real OpenAI, real MediaPipe or a real Supabase project**. Licensed photo library is empty. AI Beauty Studio is only an entry page |
| 5 | Voice, photo analysis, personalization | Not started |
| 6 | iPhone testing, fixes, deployment | Not started |

## What works now
12 scenes (10 tasks each), 10 styles, 63 poses with diagrams, a style-ordered shooting plan, step-by-step one-at-a-time coaching, preference form, consent flags, 17 routed pages, and (Phase 2):
- Real camera: rear/front switch, grid, 3/5/10 s countdown, canvas capture, preview → retake / save.
- Camera lifecycle: stream released on switch, on leaving the page, and when the app is backgrounded; recoverable paused / permission / in-use / no-camera states.
- Coach overlay on the camera showing one instruction at a time for the current task.
- Local photo storage (IndexedDB), gallery, photo detail, per-photo and delete-all, storage usage and persistence request in Settings.
- Share / export through the system share sheet (Save Image → Photos), multi-photo sharing, download fallback.
- **Cloud backup (opt-in, Phase 3):** separate consents for backup and (future) AI; anonymous identity, no Email; manual or automatic backup; per-photo status; delete one cloud copy, delete both, or delete ALL cloud data and the identity. Off by default: guests make no network request and never download the cloud library.
- **Backend:** Supabase migrations (6 tables, RLS, private bucket, storage policies, photo cap) tested on real PostgreSQL; `cloud` Edge Function (`/backup`, `/photos/:id`, `/me`).
- **Target photo per task (Phase 4):** every task gets its own reference picture (AI-generated, labelled, enlargeable; shooting is blocked until a real, decoded picture exists). Camera shows target + live view in 4 layouts, 1–2 on-device pose commands (MediaPipe), and a user-triggered "AI 深度檢查" (one still, confirm dialog, every time). After the shot: compare with the target, verdict save/retouch/retake. See docs/target-library.md, docs/privacy.md.
- Offline use after first load (service worker precache), iOS "Add to Home Screen" hint.

## What does NOT work yet
- **Cloud features need your own Supabase project** (docs/cloud-setup.md); without it the switch is disabled. No restore-from-cloud.
- **AI needs a server key you set yourself** (`OPENAI_API_KEY` as a Supabase function secret, docs/cloud-setup.md step 7). Without it, target photos and AI checks say so. Plans and step instructions remain rule-based.
- **The licensed photo library is empty**; all target pictures come from AI generation, whose quality nobody has judged yet. Reference pictures are 2:3, the camera 3:4.
- **The on-device pose check needs the MediaPipe model file** (`npm run fetch:pose-model`); I could not download it, so MediaPipe has never run. Without it the live check says it is unavailable.
- **AI Beauty Studio is not built** (entry page only). Environment-analysis page and photo analysis/compare history pages still say "not finished" (the `/ai/environment/analyze` server route exists, no screen uses it yet).
- **No voice** (Phase 5).
- Wife preferences are saved but do not yet influence plans.
- **Nothing camera/PWA-related has been run on a real iPhone.** Automated tests use Chromium with a synthetic camera.
- Saved photo resolution is the video stream's (not full sensor resolution), because the Image Capture API is unavailable on iOS Safari.
- Pose images are schematic diagrams, not photographs.
