import { Dialog } from './Dialog';
import type { Preview } from '@/hooks/useAiCompare';
import type { AiProviderName, LiveCompareResult, ResultCompareResult, Verdict } from '@/types/ai';

/** The consent step: shows exactly the two pictures that will be sent, and what happens to them. */
export function AiConfirmDialog({ preview, busy, kind, note, onConfirm, onCancel }: { preview: Preview; busy: boolean; kind: 'live' | 'result'; note?: string | null; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog
      title="送出這兩張圖給 AI 分析？"
      busy={busy}
      onClose={onCancel}
      actions={[
        { label: busy ? '分析中…' : '同意並送出這一次', kind: 'primary', onClick: onConfirm, disabled: busy },
        { label: '取消，不送出', onClick: onCancel, disabled: busy },
      ]}
    >
      <div className="flex gap-3" data-testid="ai-confirm-preview">
        <figure className="flex-1"><img src={preview.targetUrl} alt="將送出的目標照片" className="aspect-[3/4] w-full rounded-xl bg-cream-deep object-contain" /><figcaption className="mt-1 text-center text-xs">目標照片</figcaption></figure>
        <figure className="flex-1"><img src={preview.actualUrl} alt={kind === 'live' ? '將送出的現場畫面' : '將送出的這張照片'} className="aspect-[3/4] w-full rounded-xl bg-cream-deep object-contain" /><figcaption className="mt-1 text-center text-xs">{kind === 'live' ? '現場畫面（這一格）' : '剛拍的照片'}</figcaption></figure>
      </div>
      <ul className="mt-4 list-disc space-y-1.5 pl-5">
        <li>只送出上面這兩張（已縮小，不含位置等資訊），只這一次。App 不會持續上傳影片。</li>
        <li data-testid="ai-provider-note">{note ?? '圖片經我們的伺服器轉送給 AI 供應商分析。我們不儲存圖片；供應商可能依其政策暫時保留。'}</li>
        <li>按「同意」會同時開啟「允許 AI 分析」，之後可在「隱私設定」關閉。每次送出前都會再確認。</li>
      </ul>
    </Dialog>
  );
}

export function MockBanner({ provider }: { provider: AiProviderName }) {
  if (provider !== 'mock') return null;
  return <p role="status" data-testid="mock-banner" className="mb-2 rounded-lg bg-gold/25 px-2 py-1 text-xs font-semibold">示範模式：這是固定的範例文字，沒有真的分析你的照片。</p>;
}

const verdictText: Record<Verdict, { label: string; tone: string }> = {
  save: { label: '建議保留', tone: 'bg-[#e4efdc]' },
  retouch: { label: '修一下會更好', tone: 'bg-[#f6ecd2]' },
  retake: { label: '建議重拍', tone: 'bg-blush' },
  unclear: { label: 'AI 無法確定', tone: 'bg-cream-deep' },
};

const who = { husband: '老公', wife: '老婆', both: '兩人' } as const;

export function DifferenceList({ result }: { result: LiveCompareResult }) {
  if (!result.differences.length) return <p className="text-sm">{result.lowConfidence ? '看不太出來，AI 沒有把握給建議。' : '跟目標照片很接近，沒有明顯要改的地方。'}</p>;
  return (
    <ol className="space-y-1.5">
      {result.differences.map((d) => (
        <li key={d.aspect + d.command} className="text-[15px] leading-snug"><span className="mr-2 text-xs text-gold">{who[d.target]}</span>{d.command}</li>
      ))}
    </ol>
  );
}

export function VerdictCard({ result, provider }: { result: ResultCompareResult; provider: AiProviderName }) {
  const v = verdictText[result.verdict];
  return (
    <section data-testid="verdict-card" aria-label="AI 比較結果" className={`rounded-2xl p-4 ${v.tone}`}>
      <MockBanner provider={provider} />
      <p className="font-display text-lg font-semibold" data-testid="verdict">{v.label}</p>
      {result.verdictReason ? <p className="mt-1 text-sm">{result.verdictReason}</p> : null}
      {result.summary ? <p className="mt-2 text-sm text-cocoa-soft">{result.summary}</p> : null}
      {result.differences.length ? (
        <div className="mt-3"><p className="text-xs font-semibold text-gold-deep">和目標照片的差異</p><div className="mt-1"><DifferenceList result={result} /></div></div>
      ) : null}
      {result.nextShotAdvice ? <p className="mt-3 text-sm"><span className="font-semibold">下一張：</span>{result.nextShotAdvice}</p> : null}
      <p className="mt-3 text-xs text-stone">信心 {Math.round(result.confidence * 100)}%{result.lowConfidence ? '（偏低，僅供參考）' : ''}。這是 AI 的參考意見，不是標準答案。</p>
    </section>
  );
}
