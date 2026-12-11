# Connecting WifeShot to your own Supabase project

Without this the app runs fully offline and the cloud switch is disabled ("這個版本還沒有連接雲端服務").

1. **Create a project** at supabase.com. Note the Project URL and the anon/publishable key.
2. **Apply the schema:** `supabase link --project-ref <ref>` then `supabase db push` (runs `supabase/migrations/*.sql`).
3. **Enable anonymous sign-ins:** Authentication → Sign In / Providers → "Allow anonymous sign-ins".
4. **Protect against abuse (important).** Anonymous sign-ups cost nothing, so anyone can mint identities. Enable CAPTCHA (Turnstile or hCaptcha) for anonymous sign-ins and review the anonymous sign-in rate limit. `supabase/config.toml` carries the local/CLI equivalents; verify key names against the current Supabase docs. WifeShot's own caps (500 photos per identity, 10 MB per file, image types only) bound the damage of one identity but not the number of identities.
5. **Deploy the function:** `supabase functions deploy cloud`. `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform. Do not put the service-role key in the frontend or in Vercel env vars.
6. **Configure the frontend** (Vercel env vars or `.env.local`, see `.env.example`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. These two are public by design.
7. **AI (Phase 4, optional).** Without this the app still works; target photos and AI checks say the server is not configured.
   - Apply the new migration (`supabase db push`): creates `target_images` (server-only), the atomic `claim_target_image()` function and the public `targets` bucket.
   - Set the key as a **function secret**, never in the frontend: `supabase secrets set OPENAI_API_KEY=sk-…`. Optional: `OPENAI_VISION_MODEL` (default `gpt-4o`), `OPENAI_IMAGE_MODEL` (default `gpt-image-1`), `AI_TARGET_DAILY_CAP` (default 150).
   - Deploy: `supabase functions deploy ai` (JWT verification is on, see `supabase/config.toml`).
   - `gpt-image-1` may require OpenAI organisation verification; if image generation answers "unavailable", check that first. Image generation costs money per picture: set a spending limit in the OpenAI dashboard.
   - `AI_DEMO_MODE=true` (only used when no key is set) returns fixed, clearly labelled sample answers and never generates images.
8. **Verify** with the checklist in docs/device-testing.md (section "Real cloud project"). Nothing here has been run against a real project yet.
