import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ShootingTask, TargetState } from '@/features/target/types';
import { failureText, sourceLabel } from '@/features/target/labels';
import { ImageViewer } from './ImageViewer';

interface Props {
  task: ShootingTask;
  state: TargetState;
  imageUrl: string | null;
  onRetry: () => void;
  onUseApproximate: () => void;
  /** User agrees to ask the server for a reference photo (sends only pose/scene/style codes). */
  onAllowGeneration: () => void;
}

/** The big target photo on the task screen. Every state is shown honestly: preparing, failed (with retry), or a real, enlargeable picture. */
export function TargetImageCard({ task, state, imageUrl, onRetry, onUseApproximate, onAllowGeneration }: Props) {
  const [open, setOpen] = useState(false);
  // Remembered per picture URL, so a new picture (after a retry) starts fresh without an effect.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = !!imageUrl && brokenUrl === imageUrl;

  if (state.status === 'ready' && imageUrl && !broken) {
    return (
      <figure data-testid="target-card" data-source={state.source}>
        <button type="button" onClick={() => setOpen(true)} aria-label="放大目標照片" className="block w-full overflow-hidden rounded-3xl bg-cream-deep">
          <img src={imageUrl} alt={`${task.title}的目標照片`} data-testid="target-image" onError={() => setBrokenUrl(imageUrl)} className="mx-auto max-h-[62vh] w-full object-contain" />
        </button>
        <figcaption className="mt-2 text-xs leading-relaxed text-stone">
          <span data-testid="target-source" className={state.approximate ? 'font-semibold text-gold-deep' : ''}>{sourceLabel[state.source]}</span>
          {state.description ? `・${state.description}` : ''}
        </figcaption>
        {open ? <ImageViewer src={imageUrl} alt={`${task.title}的目標照片`} onClose={() => setOpen(false)} /> : null}
      </figure>
    );
  }

  if (state.status === 'ready' && broken) {
    return (
      <div role="alert" data-testid="target-load-failed" className="rounded-3xl bg-blush-soft p-5">
        <p className="font-display text-lg font-semibold">目標照片載入失敗</p>
        <p className="mt-1 text-sm text-cocoa-soft">圖片檔案無法顯示，所以還不能開始拍攝。</p>
        <button type="button" onClick={() => { setBrokenUrl(null); onRetry(); }} className="mt-4 w-full rounded-full bg-cocoa px-6 py-3 font-semibold text-cream">重新載入</button>
      </div>
    );
  }

  if (state.status === 'failed' && state.reason !== 'not-generated') {
    if (state.reason === 'consent') {
      return (
        <div data-testid="target-consent" className="frame rounded-3xl bg-white/70 p-5">
          <p className="font-display text-lg font-semibold">要產生這個任務的目標照片</p>
          <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">
            目標照片是依場景、風格和姿勢，由雲端 AI 生成的示意圖。允許後只會送出<strong>場景、風格、姿勢的代號</strong>，不會上傳你們的任何照片。
            生成的圖是共用的示意圖，不是真實拍攝的照片。
          </p>
          <div className="mt-4 space-y-2">
            <button type="button" onClick={onAllowGeneration} className="w-full rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream">允許並產生目標照片</button>
            {state.fallbackAvailable ? <button type="button" onClick={onUseApproximate} className="w-full rounded-full border border-cocoa/20 bg-white/60 px-6 py-3 text-cocoa">改用近似的授權範例照</button> : null}
          </div>
          <div className="frame-b h-2" />
        </div>
      );
    }
    const t = failureText[state.reason];
    return (
      <div role="alert" data-testid="target-failed" className="rounded-3xl bg-blush-soft p-5">
        <p className="font-display text-lg font-semibold">{t.title}</p>
        <p className="mt-1 text-sm leading-relaxed text-cocoa-soft">{t.body}</p>
        <p className="mt-2 text-xs text-stone">沒有目標照片，就不能開始這個任務的拍攝。</p>
        <Link to="/targets" className="mt-2 block text-xs text-cocoa-soft underline">改用自己的照片：複製提示詞，到 Gemini／ChatGPT 出圖後匯入</Link>
        <div className="mt-4 space-y-2">
          <button type="button" onClick={onRetry} className="w-full rounded-full bg-cocoa px-6 py-3 font-semibold text-cream">重試</button>
          {state.fallbackAvailable ? <button type="button" onClick={onUseApproximate} className="w-full rounded-full border border-cocoa/20 bg-white/60 px-6 py-3 text-cocoa">改用近似的授權範例照</button> : null}
        </div>
      </div>
    );
  }

  return (
    <div role="status" data-testid="target-loading" className="grid aspect-[2/3] max-h-[62vh] w-full place-items-center rounded-3xl bg-cream-deep p-6 text-center">
      <div>
        <div aria-hidden className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gold-deep/30 border-t-gold-deep" />
        <p className="mt-3 text-sm text-cocoa-soft">{state.status === 'generating' && state.phase === 'cloud' ? '正在產生這個任務的目標照片…（約 10–60 秒）' : '正在準備目標照片…'}</p>
      </div>
    </div>
  );
}
