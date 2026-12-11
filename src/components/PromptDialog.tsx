import { useRef, useState } from 'react';
import { Dialog } from './Dialog';

async function copyText(text: string, el: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // iOS Safari without clipboard permission: select the text so a long-press → Copy works, and try the old command.
    if (!el) return false;
    el.focus();
    el.select();
    el.setSelectionRange(0, text.length);
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}

/**
 * Hands the person the prompt for one reference photo, to paste into their own free Gemini or ChatGPT, and then import the
 * result. Nothing is sent from here; the prompt is text built from pose codes.
 */
export function PromptDialog({ title, prompt, onClose }: { title: string; prompt: string; onClose: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const copy = async () => setState((await copyText(prompt, ref.current)) ? 'copied' : 'manual');

  return (
    <Dialog
      title={`「${title}」的提示詞`}
      onClose={onClose}
      actions={[
        { label: state === 'copied' ? '已複製 ✓' : '複製提示詞', kind: 'primary', onClick: copy },
        { label: '關閉', onClick: onClose },
      ]}
    >
      <ol className="list-decimal space-y-1 pl-5">
        <li>按「複製提示詞」。</li>
        <li>
          打開 <a className="font-semibold underline" href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">Gemini</a> 或{' '}
          <a className="font-semibold underline" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT</a>（可用 Google 帳號登入，免費額度即可），貼上，請它畫一張直式照片。
        </li>
        <li>把圖片存到相簿。</li>
        <li>回到這裡，按這個任務的「匯入照片」。</li>
      </ol>
      <textarea
        ref={ref}
        readOnly
        value={prompt}
        data-testid="prompt-text"
        aria-label="提示詞"
        rows={7}
        onFocus={(e) => e.currentTarget.select()}
        className="mt-3 w-full rounded-xl border border-cocoa/15 bg-white/70 p-3 text-xs leading-relaxed text-cocoa"
      />
      {state === 'manual' ? <p role="status" className="mt-2 text-xs text-gold-deep">這個瀏覽器不允許自動複製。上面的文字已選取，請長按選「拷貝」。</p> : null}
      <p className="mt-2 text-xs text-stone">這段文字只由場景、風格、姿勢組成，不含任何個人資料。你匯入的照片只會存在這支手機，不會上傳。</p>
    </Dialog>
  );
}
