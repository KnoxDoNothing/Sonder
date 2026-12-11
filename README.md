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
| 5 | Sample-photos page, environment analysis, camera AI (light check, ready cue, optional auto-shutter, in-app pose model download), multi-provider server (Cloudflare free images, Gemini/OpenAI vision) | Implemented, automated tests pass; **never run against real Cloudflare/Gemini/OpenAI/Supabase or real MediaPipe**. Photo scoring, best-of-group picking, retouching and personalization are **not built** |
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
- **Sample photos page (`/targets`):** per-task generate / retry, batch generate with cancel, copy the prompt to make the picture in your own free Gemini or ChatGPT, import your own photo, enlarge, delete (docs/target-library.md).
- **Google sign-in** (隱私設定 → 帳號): upgrades the anonymous identity in place or signs in; optional server rule `AI_REQUIRE_SIGN_IN=true`. It is identity only: it does **not** unlock free Gemini/ChatGPT image generation (neither offers that to third-party apps; see docs/cloud-setup.md step 8).
- **Environment analysis (`/environment`):** one photo of the place, confirmed before sending → light direction and quality, clutter, suggested shot size; apply the suggested scene; tips shown on the task screen.
- **Camera AI:** on-device pose checks plus brightness advice (dark / backlit-like / blown out), "✓ 姿勢到位" cue, optional auto-shutter (off by default), pose model downloadable inside the app, "下一個任務" after saving.
- Offline use after first load (service worker precache), iOS "Add to Home Screen" hint.

## What does NOT work yet
- **Cloud features need your own Supabase project** (docs/cloud-setup.md); without it the switch is disabled. No restore-from-cloud.
- **AI needs server secrets you set yourself** (docs/cloud-setup.md step 7): free picture drawing needs a Cloudflare account ID and token; photo understanding needs an OpenAI or Gemini key. **Gemini's free tier cannot draw pictures** and may use free-tier content to improve Google's products. Without secrets the screens say so. Plans and step instructions remain rule-based.
- **The licensed photo library is empty**; all target pictures come from AI generation, whose quality nobody has judged yet. Reference pictures are 2:3, the camera 3:4.
- **Pose model without cross-origin problems:** the build downloads it into the app, `vercel.json` / the dev server also proxy it from the app's own address, and 設定 → 姿勢功能診斷 checks model, WASM and engine on the phone. Still never run with a real model in my sandbox. Older note: press "下載姿勢模型" in the camera, or `npm run fetch:pose-model`. I could not download it in my sandbox, so MediaPipe has never run. Without it the live check says it is unavailable.
- **AI Beauty Studio is not built** (entry page only). Single-photo scoring (`/analysis`), best-of-group (`/compare`) and a separate composition page (`/composition`) still say "not finished" (live composition advice is in the camera; result comparison is on the preview screen).
- Voice hints exist (switch in the camera) but have never run on a real iPhone.
- Wife preferences are saved but do not yet influence plans.
- **Nothing camera/PWA-related has been run on a real iPhone.** Automated tests use Chromium with a synthetic camera.
- Saved photo resolution is the video stream's (not full sensor resolution), because the Image Capture API is unavailable on iOS Safari.
- Pose images are schematic diagrams, not photographs.
