# Target photos (reference pictures)

Every shooting task needs a reference photo that matches its scene, style and pose. This is how the app gets one, and how to add licensed photos.

## Source order
0. **A photo you imported for this task** (device only, never uploaded): always wins, and needs no consent or network.
1. **Licensed library** (`src/data/targets/manifest.ts`, files in `public/targets/`): a photo made for this exact task or pose.
2. **Device copy**: a picture generated earlier is kept in IndexedDB (60 pictures max, oldest dropped) and shown again without any network.
3. **AI generation** (Edge Function `ai`, route `POST /ai/target`). The picture source is chosen by the server: Cloudflare FLUX.1 schnell (free allowance), Gemini image (paid tier only) or OpenAI `gpt-image-1`; see docs/cloud-setup.md step 7. Needs the user's consent (`consentTargetGeneration`).
4. **Fallback**: if generation fails, a licensed photo of the same scene and style is offered. It is labelled "近似範例" and the user chooses to use it; it is never swapped in silently. If there is none, the task shows the reason and a retry button.

A task becomes `ready` only after the picture was **downloaded and really decoded** as an image of usable size (shortest side ≥ 256 px, aspect ratio between 0.4 and 2.5). Shooting for a task is blocked until then; "自由拍攝" (free shooting, no comparison) is always available.

## The sample-photos page (`/targets`, 範例照片)
Lists every task of the chosen scene and style. Opening it only looks on the device (own photo, library, saved copy): it never generates anything by itself. Per task: **AI 產生 / 重試**, **複製提示詞** (the prompt built from the pose codes, with links to Gemini and ChatGPT where you can make the picture free under your own account), **匯入照片** (JPEG/PNG/WebP, ≤ 25 MB, re-encoded to ≤ 1536 px, EXIF removed), enlarge, remove. **產生缺少的 N 張** generates one at a time, can be cancelled, waits and retries once when the provider is busy, and stops with an honest message when consent is missing, the network is down, the daily cap is reached or the provider's free allowance is used up. Pictures already made are kept.

## The library is empty
**No licensed photographs ship with this project.** The manifest is an empty list, so in the current build every target photo comes from AI generation. Nothing in the app implies otherwise. The reference pictures it shows are labelled "AI 生成的示意照片（不是真實拍攝）".

## Adding a licensed photo
1. Obtain a photo whose licence allows this use (CC0, or a licence you hold). Keep the proof.
2. Put the file in `public/targets/` (plain name, jpg/png/webp, ≤ 1.5 MB, shortest side ≥ 256 px, portrait around 2:3 or 3:4 works best).
3. Add an entry to `libraryManifest`:
```ts
{ id: 'cafe-window-01', file: 'cafe-window-01.jpg', sceneId: 'cafe', styleId: 'korean-influencer',
  taskId: 'cafe-01', poseId: 'classic-looking-back', shotType: 'half-body',
  description: '靠窗，側光，回眸半身', width: 1200, height: 1800,
  license: { name: 'CC0 1.0', attribution: 'Photographer name', sourceUrl: 'https://…' } }
```
4. Run `npm run validate:targets`. It checks that the file exists and really is that size, ids exist in the app's data, the licence fields are filled and `sourceUrl` is https. It exits 1 on any problem.

Matching: `taskId` equal → exact; `poseId` equal → pose match (both may be THE target). Same scene+style with the same `shotType`, or just same scene+style, are fallbacks only. A different scene or style never matches.

## AI generation: what is sent and cached
- The client sends **only attribute codes** (scene, style, shot type, pose category and directions, camera position, arm/leg shape, seated). The server rebuilds the prompt from those closed vocabularies; no free text from the client reaches the model, and no user photo is involved.
- Pictures are shared between users: the cache key is `v1.<attributes>`. The same attributes yield the same stored picture (public bucket `targets`, table `target_images`).
- Cost control: a daily cap on new generations (`AI_TARGET_DAILY_CAP`, default 80 on the Cloudflare free source, else 150) and a per-user hourly limit (40). Up to about 1200 distinct pictures can ever exist (12 scenes × 10 styles × tasks/poses); they are generated only when somebody needs them.
- The OpenAI output is 1024×1536 (2:3). Cloudflare's size is chosen by Cloudflare and was not verified; the app accepts any picture whose shortest side is ≥ 256 px and aspect ratio is between 0.4 and 2.5. The camera is 3:4, so the picture is shown contained, not cropped.
- Whether the picture "matches" the pose is the image model's best effort. **Nobody has checked the quality of generated pictures yet** (see docs/device-testing.md).
