// Supabase Edge Function entry (Deno). All decisions live in handler.ts (unit-tested in Node); this file only connects
// it to real services.
//
// Secrets (set with `supabase secrets set`, never committed, never sent to the browser):
//   OPENAI_API_KEY        required for real AI. Without it the function answers 503 "ai_not_configured".
//   OPENAI_VISION_MODEL   optional, default gpt-4o
//   OPENAI_IMAGE_MODEL    optional, default gpt-image-1
//   AI_DEMO_MODE=true     optional: with NO key, serve clearly-labelled fixed demo answers (vision only)
//   AI_TARGET_DAILY_CAP   optional, default 150 image generations per rolling 24 h (spend guard)
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are injected by the platform. The service-role key is used only
// to verify the caller and to write the shared reference-image cache.
import { createClient } from '@supabase/supabase-js';
import { createAiHandler, type TargetStore } from './handler.ts';
import { createDemoProvider, createOpenAiProvider, type AiProvider } from './provider.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const BUCKET = 'targets';

const openAiKey = Deno.env.get('OPENAI_API_KEY');
const provider: AiProvider | null = openAiKey
  ? createOpenAiProvider({ apiKey: openAiKey, visionModel: Deno.env.get('OPENAI_VISION_MODEL') || undefined, imageModel: Deno.env.get('OPENAI_IMAGE_MODEL') || undefined })
  : Deno.env.get('AI_DEMO_MODE') === 'true'
    ? createDemoProvider()
    : null;

const targets: TargetStore = {
  async claim(key, sceneId, styleId) {
    const { data, error } = await admin.rpc('claim_target_image', { p_key: key, p_scene: sceneId, p_style: styleId });
    if (error) throw error;
    return data as 'claimed' | 'ready' | 'in_progress';
  },
  async countClaimsSince(since) {
    const { count, error } = await admin.from('target_images').select('key', { count: 'exact', head: true }).gte('claimed_at', new Date(since).toISOString());
    if (error) throw error;
    return count ?? 0;
  },
  async putImage(path, bytes, mime) {
    const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
    if (error) throw error;
  },
  async markReady(key, path, model) {
    const { error } = await admin.from('target_images').update({ status: 'ready', storage_path: path, model, error_kind: null, updated_at: new Date().toISOString() }).eq('key', key);
    if (error) throw error;
  },
  async markFailed(key, kind) {
    const { error } = await admin.from('target_images').update({ status: 'failed', error_kind: kind.slice(0, 40), updated_at: new Date().toISOString() }).eq('key', key);
    if (error) throw error;
  },
  publicUrl: (path) => admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
};

const handler = createAiHandler({
  now: () => Date.now(),
  authenticate: async (header) => {
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { userId: data.user.id };
  },
  provider,
  targets,
  log: (e) => console.log(JSON.stringify(e)), // operational facts only: route, outcome, duration, provider name
  limits: { targetDaily: Number(Deno.env.get('AI_TARGET_DAILY_CAP')) || 150 },
});

Deno.serve(handler);
