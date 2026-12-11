import { useCallback, useEffect, useRef } from 'react';

/** Don't repeat the same words within this time, and never pile up several sentences. */
export const REPEAT_MS = 8000;

export function shouldSpeak(last: { text: string; at: number } | null, text: string, now: number, speaking: boolean): boolean {
  if (!text || speaking) return false;
  return !(last && last.text === text && now - last.at < REPEAT_MS);
}

/** Reads short commands aloud with the phone's own speech engine (nothing is sent anywhere). */
export function useSpeaker(enabled: boolean) {
  const last = useRef<{ text: string; at: number } | null>(null);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!enabled && supported) window.speechSynthesis.cancel();
    return () => { if (supported) window.speechSynthesis.cancel(); };
  }, [enabled, supported]);

  const say = useCallback((text: string) => {
    if (!enabled || !supported) return;
    const synth = window.speechSynthesis;
    const now = Date.now();
    if (!shouldSpeak(last.current, text, now, synth.speaking)) return;
    last.current = { text, at: now };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    u.rate = 1.05;
    synth.speak(u);
  }, [enabled, supported]);

  return { say, supported };
}
