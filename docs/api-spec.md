# API specification

## Implemented (Phase 3): Edge Function `cloud`
Source: `supabase/functions/cloud/` (`handler.ts` = pure, unit-tested logic; `index.ts` = Deno entry wiring real Supabase clients). Bearer JWT required (anonymous-auth tokens are fine). JSON errors: `{ "error": { "code", "message" } }`; internals are never returned.

| Endpoint | Purpose | Notes |
|---|---|---|
| `POST /cloud/backup` | Register a photo the client **already uploaded** to `photos/<uid>/<id>.<ext>` | Body (strict, Zod): `photoId` uuid, `mime`, `width`, `height`, optional `takenAt`, `sceneId`, `styleId`, `poseId`, `taskKey`. The server derives the path from the authenticated user, checks the object exists and its type matches, and stores `byte_size` **from the stored object**, not from the client. Idempotent: `201 created`, `200 exists`. Errors: 400 invalid, 409 `object_missing`, 413, 422 `mime_mismatch`/`bad_size`, 403 `quota_exceeded`, 429 `rate_limited` |
| `DELETE /cloud/photos/:id` | Delete one photo's file **then** its row | Idempotent-safe order: if file removal fails the row stays so a retry can finish. 404 if not the caller's |
| `DELETE /cloud/me` | Delete every file in the caller's folder, then the anonymous identity (cascades all rows) | Uses the service role, only here. Identity is kept if file removal fails so the user can retry. Aborts if a listed path is outside the caller's folder |

Rate limiting: 60 requests/min per user, **best-effort per function instance** (serverless instances do not share memory). It is a speed bump, not a guarantee; use platform limits for real protection.

CORS allows any origin: authentication is a bearer token, not cookies.

### Why uploads do not go through the function
The client uploads the file straight to Storage (the Storage policy already restricts it to the user's own folder) and then calls `/cloud/backup`. Sending photos through an Edge Function would add size and memory limits and duplicate policy that Storage already enforces. The function adds what Storage cannot: verification of what was actually stored. A consequence: if an upload succeeds but registration fails, an unregistered object exists until the next backup registers it or "delete all" removes it.

## Implemented (Phase 4): Edge Function `ai`
Source: `supabase/functions/ai/` (`handler.ts` pure and unit-tested; `provider.ts` the OpenAI adapter and the provider interface; `providers.ts` the Gemini and Cloudflare adapters plus provider selection (`selectProviders`); `index.ts` Deno entry). Bearer token required on every route except `GET /ai/status` (`verify_jwt = false` in `supabase/config.toml`; the handler authenticates itself). Same error shape as `cloud`. Images are JSON base64 JPEG/PNG/WebP, validated by magic bytes and size, never stored or logged. Every model answer is parsed against a strict Zod schema; out-of-range or low-confidence parts are dropped by the server (differences under 0.4 confidence dropped; overall under 0.5 → `lowConfidence` and an `unclear` verdict; free text is stripped of URLs and control characters).

| Endpoint | Purpose |
|---|---|
| `GET /ai/status` | **Public, no auth, no data.** `{ provider, vision, imageGeneration, imageProvider, visionNote, imageNote, requiresSignIn }`. `provider` = who answers vision (`openai` / `gemini` / `mock` / `none`), `imageProvider` = who draws (`cloudflare` / `gemini` / `openai` / `mock` / `none`); the notes are the server's own words about what the provider does with data |
| `POST /ai/environment/analyze` | One picture → scene guess, light direction/quality, clutter, suggested shot type, with confidence |
| `POST /ai/compare` | `mode: "live"`: target + current frame → at most 2 short commands. `mode: "result"`: target + photo → up to 3 differences, `verdict` save / retouch / retake / unclear, retouch suggestions, next-shot advice |
| `POST /ai/target` | `{ attrs }` (closed vocabulary codes only) → `{ status: "ready", url }`, `{ status: "generating" }` (client polls) or an error. Shared cache, daily cap, per-user hourly limit (default 40, enough for one batch of a 10-task plan) |

Errors: 400 invalid, 401, 403 `sign_in_required` (only when the operator sets `AI_REQUIRE_SIGN_IN=true`), 413, 429 `rate_limited`/`daily_cap`/`ai_quota` (the provider's own free allowance is used up), 502 provider failure (message is only a kind such as `timeout`, never an upstream message), 503 `ai_not_configured` / `image_generation_unavailable`.

The earlier plan for `/coach/plan` and `/coach/next` was dropped: the target-photo comparison replaces it.

## Planned (Phase 5), not implemented
`/photos/analyze`, `/photos/compare` (history), `/coach/recommend`, personalised plans. These will live in the same function family behind a provider adapter, with Zod-validated JSON, timeouts and retries.

## Not planned
Restore from cloud. An anonymous identity cannot be recovered after the device or browser data is gone, so there is nothing a restore could authenticate against.
