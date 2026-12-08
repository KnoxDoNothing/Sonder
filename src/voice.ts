export const voiceOk = typeof window !== 'undefined' && 'speechSynthesis' in window

/** iOS 要求第一次語音必須在使用者點擊時觸發，所以在「開啟相機」按鈕裡先呼叫這個。 */
export function unlockVoice() {
  if (!voiceOk) return
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) } catch { /* 文字指令仍可使用 */ }
}
export function say(text: string, rate = 1): boolean {
  if (!voiceOk) return false
  try {
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'zh-TW'; u.rate = rate
    const v = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith('zh-TW'))
    if (v) u.voice = v
    speechSynthesis.speak(u)
    return true
  } catch { return false }
}
export const stopSay = () => { if (voiceOk) try { speechSynthesis.cancel() } catch { /* noop */ } }
