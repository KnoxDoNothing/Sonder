# Architecture and technical decisions

## Status
Phases 0–3 and the Phase 4 core (target photos, on-device pose, AI compare) are implemented and pass automated tests. Phase 2 is **not yet verified on a real iPhone**, and Phase 3 is **not yet verified against a real Supabase project**. See README for the checklist and what is **not** done.

## Stack as installed (resolved by npm on 2026-12-09)
React 19.3.1, Vite 8.4.2, TypeScript 6.0.3, Tailwind 4.3.5, React Router 7.18.7, Zustand 5.1.0, Dexie 4.4.7, Zod 4.6.7, vite-plugin-pwa 2.0.0, Vitest 5.1.2, Playwright 1.65.2, @mediapipe/tasks-vision 1.3.0.

Notes:
- npm installed TypeScript 6.0.3 although 7.0.2 is published. I did not investigate why; TS 6 typechecks the project cleanly, so it is kept.
- `@mediapipe/tasks-vision` is used for the on-device live check but has **never been run** by me (no model file was reachable). Pose Landmarker behaviour on iOS Safari is untested.
- `npm audit` reports 4 moderate findings in `glob`/`minimatch`, reached through `vite-plugin-pwa → workbox-build`. These packages run at build time and are not part of the shipped bundle. `npm audit fix --force` would downgrade vite-plugin-pwa, so it was not applied.

## Layout
`src/data` holds the content libraries (scenes, styles, poses) as typed data, never inside components. `src/features/coach` holds the rule-based planner and instruction builder. `src/stores` holds persisted Zustand state. `src/pages` holds the 17 routed pages. `scripts/` generates pose diagrams and PWA icons.

## Key decisions
1. **Content is data.** 63 poses, 10 styles, 12 scenes × 10 tasks live in `src/data/**`. A test checks every required pose field, unique ids, and that every task references an existing pose.
2. **Pose images are schematic.** `reference_image` points at SVGs generated from pose parameters by `scripts/generate-pose-diagrams.ts`. They show intended direction only, not measured angles. They are regenerated on `predev` and `prebuild`.
3. **Phase 1 coaching is rule-based, not AI.** `buildInstructions` and `planTasks` read the libraries only. The UI says so. Instructions are validated by a Zod schema that Phase 4 AI output will reuse.
4. **Unfinished features render an explicit "not finished" page** with the phase number, never fake data.
5. **Consent is two separate flags** (AI upload, cloud backup), both default off. They only record a choice in Phase 1; nothing is sent anywhere.
6. **Secrets stay server-side.** No AI provider key will exist in the frontend (Phase 4, via Supabase Edge Functions).

## Phase 2 decisions
1. **Photos are stored as `ArrayBuffer`, not `Blob`**, because iOS Safari's IndexedDB has a history of Blob-storage bugs. Metadata + 480px thumbnail (`photos`) and full image (`photoData`) are separate tables, written in one transaction, so the gallery never loads full-size images.
2. **`CameraController` is dependency-injected and framework-free** so lifecycle races are unit-testable. It always releases the previous stream before requesting a new one, and a `start()` that is overtaken releases its own late stream.
3. **`useCamera` releases the camera** on unmount, on `visibilitychange` hidden (iOS app switch), and on camera switch; it resumes when visible again; an OS-ended track shows a recoverable paused state.
4. **Capture is Canvas from the video frame**, not the Image Capture API (unsupported on iOS Safari). Consequence: the saved resolution is the video stream's, not the sensor's full photo resolution. Longest edge is capped at 2560.
5. **The front-camera preview is mirrored, the saved photo is not** (matches the iPhone Camera default). Easy to change if you prefer mirrored saves.
6. **The preview is letterboxed (`object-contain`)**, not cropped, so the picture shown, the grid and the saved image are the same frame. Sizing uses CSS container-query units (Safari 16+).
7. **Export to the Photos library uses the Web Share API** (share sheet → Save Image); iOS web apps have no direct API for it. Falls back to a file download.
8. **The first camera open is an explicit button** (a pre-permission explanation); afterwards the camera starts directly.
9. An unsaved capture lives only in memory (`captureStore`, not persisted) and is discarded on reload by design.

## Phase 3 decisions
1. **The cloud is optional and lazy.** `@supabase/supabase-js` is dynamically imported only when a cloud action runs and a session or consent exists, so guests download none of it (a 219 KB chunk) and contact no server.
2. **`CloudApi` interface** with a Supabase implementation and an in-memory test double; `CloudService` holds the rules (consent gate, idempotency, ordering, retry state) and is tested without a network.
3. **Backup = upload to Storage under RLS, then register via `POST /cloud/backup`**, so the server records what was really stored. See docs/api-spec.md for why files do not pass through the function.
4. **Per-photo backup state is local** (`backups` table, Dexie v2) and records which identity holds the copy; after an identity change, old "synced" marks are not trusted and photos are re-uploaded.
5. **Consent is recorded only after the identity was created successfully**; withdrawing stops uploads; deletion never requires consent.
6. **Deletes are ordered for retry safety:** file before row; cloud before local when deleting both; identity last when wiping.
7. **Server-only writes for AI results** (tables grant clients no INSERT).
8. **Dependency-injected function handler** so the security logic is tested in Node; the Deno entry is a thin adapter type-checked with Deno.

## Phase 4 decisions (target photo + live comparison)
1. **Provider = OpenAI.** Vision: Chat Completions with strict `json_schema` output; images: `gpt-image-1` (1024×1536). Only `provider.ts` knows the wire format. Keys are Supabase function secrets. A `mock` provider exists for tests and for an explicit `AI_DEMO_MODE`; it is labelled everywhere and never generates images.
2. **Target photo pipeline** (`src/features/target`): library → device cache → consent → server generation → real decode → ready, with a labelled same-scene fallback or an honest failure. Only `ready` tasks start shooting. The prompt is built **server-side** from closed vocabularies, so a client cannot inject text; pictures are cached and shared by attribute key (`target_images`, public bucket).
3. **Two-layer live check.** Layer 1 runs on the phone: MediaPipe Pose Landmarker (lite, GPU→CPU fallback) at ~5 fps, converted to at most 2 short commands (`CommandSmoother`), plus the phone-tilt sensor. The measurements are 2D image geometry, not real 3D angles, and the target is measured with the same model so both sides use the same yardstick. Layer 2 is a user-pressed AI check of one still, with a confirm dialog showing the two images. Video is never uploaded.
4. **Honest degradation.** No pose model → the UI says so and AI deep check still works. No consent → nothing is sent. No server key → "not configured". Mock answers carry a banner.
5. **Consent is enforced in the client service**, not only in the UI, and again by the dialog on every call.
6. **MediaPipe assets** are copied/downloaded into git-ignored `public/mediapipe` and `public/models` by `predev`/`prebuild` and are **not precached** by the service worker (30 MB). Offline use of the live check therefore needs one online session first (browser HTTP cache; not guaranteed).
7. **AI Beauty Studio is only an entry page** that carries the AI's retouch suggestions. No retouching exists.

## Known limitations
- No photos are bundled, so scene and style cards use text and colour swatches rather than imagery.
- E2E tests run on Chromium with iPhone 14 emulation. That is not iOS Safari. Real-device testing is required in Phase 6.
- Phase 2 automated camera tests use a synthetic device on Chromium. Real iOS behaviour (permission persistence in the installed PWA, storage eviction, share sheet) is unverified.
- No zoom, lens (ultra-wide/tele) selection, flash, or tap-to-focus.
- No photo editing, no multi-select delete in the gallery.
- Phase 4 has never run against the real OpenAI API or real MediaPipe. Reference pictures are 2:3, the camera 3:4. Generated pictures may not match the requested pose or look inconsistent between tasks.
- Phase 3 has never run against a real Supabase project. Unverified assumptions: `functions.invoke('cloud/backup')` sub-path routing, `storage.list()` returning `metadata.size`/`mimetype`, anonymous sign-in behaviour and rate-limit settings, and that default privileges match the stub.
- Anonymous identities cannot be recovered; there is no restore-from-cloud.
- Orphan objects are possible if an upload succeeds but registration fails; they are retried or removed by "delete all".
- The photo cap and the function rate limit are soft; CAPTCHA on anonymous sign-ins is required for real abuse protection (docs/cloud-setup.md).
- Sessions/tasks tables are created but unused until a later phase. The `service_role`/analysis tables are exercised only by tests.
