import { ai } from './index';

let cached: Promise<string | null> | null = null;

/**
 * What the server says it does with a photo ("sent to OpenAI…", "Gemini free tier: may be used by Google…"), for the consent
 * dialog. Public and data-free (no identity is created, nothing about the user is sent). A failure yields null and is retried
 * next time; the dialog then falls back to generic wording.
 */
export function loadVisionNote(): Promise<string | null> {
  if (!cached) {
    cached = ai.status().then((s) => s.visionNote).catch(() => {
      cached = null;
      return null;
    });
  }
  return cached;
}

/** Test hook. */
export function resetVisionNoteCache(): void {
  cached = null;
}
