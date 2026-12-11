# Privacy

## Phase 4 (current): AI
Three separate consents, all **off by default**: AI analysis (sending pictures), target-photo generation (sending only codes), cloud backup.

- **Target photos (`consentTargetGeneration`)**: sends scene, style and pose *codes* to our `ai` function, which asks OpenAI to draw a reference picture. No photo of the user is sent. It creates an anonymous identity (the function needs a signed-in caller). The generated pictures are generic and shared between users.
- **AI check / compare (`consentAiUpload`)**: only when the user presses "AI 深度檢查" or "AI 比較這張照片". The app shrinks and shows the **exact two pictures** (target + the live frame or the photo) in a dialog; nothing is sent until the user confirms, and it asks again every time. The video is never streamed; only that one still is sent. Confirming also switches the standing consent on (it can be switched off in 隱私設定); the client service refuses to call the server without both the standing consent and the per-call confirmation.
- **Processing**: pictures go from the phone to our Supabase Edge Function, which forwards them to the OpenAI API and returns a validated answer. **The function does not store or log pictures.** OpenAI processes them under its own terms and may retain API data for a period; we cannot promise otherwise and make no claim about OpenAI's storage. Check OpenAI's current API data-usage policy before relying on this.
- The on-device live check (MediaPipe pose, ~5 fps) runs entirely in the browser; frames are not uploaded.
- With no `OPENAI_API_KEY` the server answers "not configured" (or, only if the operator sets `AI_DEMO_MODE=true`, clearly labelled sample answers). Demo answers never pretend to be analysis.
- AI keys exist only as Supabase function secrets, never in the app, the repo or `.env.example`.

## Phase 3

Cloud backup exists and is **off by default**. Until the user turns it on, the app makes no request to any cloud host and does not even download the cloud library (verified by test).

- **Consent is explicit and specific.** The dialog says: what is uploaded (chosen photos and the preferences profile including notes), that an anonymous identity is created (no Email), that it **cannot be recovered**, that backup can be stopped and data deleted at any time, and that AI analysis is a separate consent. Consent is recorded only if creating the identity succeeds.
- **Separate consents:** cloud backup is independent of the AI consents (see Phase 4).
- **Photos are not uploaded automatically** unless the user also enables "auto-backup".
- **Withdrawing consent stops uploads but does not delete** cloud data; deletion is separate and always available, even after withdrawing.
- **Delete one cloud copy / delete the phone copy / delete both / delete ALL cloud data** (files, rows, profile and the anonymous identity). If a cloud delete fails, the local photo is kept and the user is told.
- Cloud access is isolated per identity by Row Level Security and Storage policies (docs/database.md). The Supabase operator and anyone with the service-role key can technically access stored files; there is no end-to-end encryption.
- The browser stores the anonymous session in `localStorage` (key `wifeshot-auth`).

## Phase 2
No network calls carry user data. No account. Settings, preferences and the current shooting setup are stored in `localStorage`; photos are stored in IndexedDB on the device. Camera frames are processed locally in the page and are never uploaded. Photos can be deleted individually or all at once (Settings). The service worker only caches the app's own static files.

The browser may evict site data under storage pressure or inactivity; Settings offers a persistence request and the UI recommends saving keepers to the Photos app via the share sheet.

## Not built
AI Beauty Studio (retouching) does not exist; nothing is sent for it.
