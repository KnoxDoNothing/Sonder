import { useLocation } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton, SecondaryButton } from '@/components/ui';
import type { RetouchKind, Verdict } from '@/types/ai';

const kindLabel: Record<RetouchKind, string> = {
  brightness: '亮度', contrast: '對比', warmth: '色溫', crop: '裁切', straighten: '拉正', skin: '膚色／皮膚', background: '背景',
};

/**
 * AI Beauty Studio entry. The retouching itself is NOT built yet, and this page says so. It carries over what the AI
 * suggested after the comparison, so nothing the user learned is lost.
 */
export function BeautyStudio() {
  const state = (useLocation().state ?? {}) as { suggestions?: { kind: RetouchKind; note: string }[]; verdict?: Verdict };
  const suggestions = state.suggestions ?? [];
  return (
    <>
      <PageHeader title="AI Beauty Studio" />
      <Page>
        <div className="frame mt-4 rounded-3xl bg-white/60 p-6" data-testid="beauty-pending">
          <p className="font-display text-lg font-semibold">修圖功能還沒完成</p>
          <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">
            這一頁目前只是入口，沒有任何修圖功能，也不會改動你的照片。亮度、對比、色溫、裁切等修圖會在後續階段實作。
          </p>
          <div className="frame-b h-2" />
        </div>

        {suggestions.length ? (
          <section className="mt-5 rounded-2xl bg-white/70 p-4" data-testid="beauty-suggestions">
            <p className="text-sm font-semibold text-gold-deep">AI 對這張照片的修圖建議（先記下來）</p>
            <ul className="mt-2 space-y-2 text-sm">
              {suggestions.map((s) => (
                <li key={s.kind}><span className="mr-2 rounded-full bg-cream-deep px-2 py-0.5 text-xs">{kindLabel[s.kind]}</span>{s.note}</li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="mt-5 text-sm text-stone">還沒有 AI 的修圖建議。在拍完照後按「AI 比較這張照片」可以取得。</p>
        )}

        <div className="mt-6 space-y-3">
          <PrimaryButton to="/gallery">回我的美照</PrimaryButton>
          <SecondaryButton to="/camera">繼續拍</SecondaryButton>
        </div>
      </Page>
    </>
  );
}
