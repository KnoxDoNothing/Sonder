// Supabase Edge Function entry (Deno). All decisions live in handler.ts (unit-tested in Node); this file only connects
// it to real services.
//
// Secrets (set with `supabase secrets set`, never committed, never sent to the browser). All optional; with none of them the
// function answers 503 "ai_not_configured" (or serves labelled demo answers when AI_DEMO_MODE=true).
//   Image generation (reference photos; receives only text built from pose codes, never a user photo):
//     CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN   FREE: Workers AI FLUX.1 schnell, 10,000 neurons/day
//     GEMINI_API_KEY + GEMINI_TIER=paid              Gemini image model (the free tier has NO image quota)
//     OPENAI_API_KEY                                 gpt-image-1 (paid)
//   Vision (environment analysis + comparison; receives the user's photos):
//     OPENAI_API_KEY                                 default when present
//     GEMINI_API_KEY                                 free tier is allowed, but Google may use free-tier content to improve its
//                                                    products; the confirm dialog says so. Set GEMINI_TIER=paid if billing is on.
//   AI_VISION_PROVIDER=openai|gemini|none, AI_IMAGE_PROVIDER=cloudflare|gemini|openai|none   force a choice (never silently replaced)
//   OPENAI_VISION_MODEL, OPENAI_IMAGE_MODEL, GEMINI_VISION_MODEL, GEMINI_IMAGE_MODEL, CLOUDFLARE_IMAGE_MODEL   optional overrides
//   AI_DEMO_MODE=true     with NO vision provider: clearly-labelled fixed demo answers (vision only, never images)
//   AI_REQUIRE_SIGN_IN=true   refuse anonymous (guest) identities: callers must have signed in with Google. Anyone can create anonymous identities for free.
//   AI_TARGET_DAILY_CAP   optional spend guard for image generations per rolling 24 h (default 80 on Cloudflare free, else 150)
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are injected by the platform. The service-role key is used only
// to verify the caller and to write the shared reference-image cache.
//import { createClient } from "@supabase/supabase-js";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createAiHandler, type TargetStore } from "./handler.ts";
import { createDemoProvider } from "./provider.ts";
import { selectProviders } from "./providers.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const BUCKET = "targets";

const selection = selectProviders(Deno.env.toObject(), {
  demoProvider: createDemoProvider,
});
const provider = selection.provider;
// Names only, never key material.
console.log(
  JSON.stringify({
    event: "ai_boot",
    vision: selection.summary.vision,
    image: selection.summary.image,
    warnings: selection.warnings,
  }),
);

const targets: TargetStore = {
  async claim(key, sceneId, styleId) {
    const { data, error } = await admin.rpc("claim_target_image", {
      p_key: key,
      p_scene: sceneId,
      p_style: styleId,
    });
    if (error) throw error;
    return data as "claimed" | "ready" | "in_progress";
  },
  async countClaimsSince(since) {
    const { count, error } = await admin
      .from("target_images")
      .select("key", { count: "exact", head: true })
      .gte("claimed_at", new Date(since).toISOString());
    if (error) throw error;
    return count ?? 0;
  },
  async putImage(path, bytes, mime) {
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: mime, upsert: true });
    if (error) throw error;
  },
  async markReady(key, path, model) {
    const { error } = await admin
      .from("target_images")
      .update({
        status: "ready",
        storage_path: path,
        model,
        error_kind: null,
        updated_at: new Date().toISOString(),
      })
      .eq("key", key);
    if (error) throw error;
  },
  async markFailed(key, kind) {
    const { error } = await admin
      .from("target_images")
      .update({
        status: "failed",
        error_kind: kind.slice(0, 40),
        updated_at: new Date().toISOString(),
      })
      .eq("key", key);
    if (error) throw error;
  },
  publicUrl: (path) =>
    admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
};

const handler = createAiHandler({
  now: () => Date.now(),
  authenticate: async (header) => {
    const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user
      ? null
      : { userId: data.user.id, anonymous: data.user.is_anonymous === true };
  },
  provider,
  targets,
  log: (e) => console.log(JSON.stringify(e)), // operational facts only: route, outcome, duration, provider name
  requireSignedIn: Deno.env.get("AI_REQUIRE_SIGN_IN") === "true",
  limits: {
    targetDaily:
      Number(Deno.env.get("AI_TARGET_DAILY_CAP")) || selection.defaultDailyCap,
  },
});

Deno.serve(handler);
