import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from '@/components/Dialog';
import { MockBanner } from '@/components/AiCompareUi';
import { Page, PageHeader } from '@/components/ui';
import { sceneById } from '@/data/scenes';
import { clutterLabel, environmentActions, lightDirectionLabel, lightQualityLabel, recommendedShotLabel } from '@/features/environment/describe';
import { useEnvironmentAnalysis } from '@/hooks/useEnvironmentAnalysis';
import { useAiStatus } from '@/hooks/useAiStatus';
import { useEnvironmentStore } from '@/stores/environmentStore';
import { useSetupStore } from '@/stores/setupStore';

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3 py-1.5 text-sm"><dt className="text-stone">{label}</dt><dd className="text-right font-medium">{value}</dd></div>;
}

/** Look at the place with AI: a still photo of the scene → light, background, suggested shot size. Sent only after the user confirms the exact picture. */
export function EnvironmentAnalysis() {
  const { stage, previewUrl, error, note, prepare, confirm, cancel, reset } = useEnvironmentAnalysis();
  const latest = useEnvironmentStore((s) => s.latest);
  const clearLatest = useEnvironmentStore((s) => s.clear);
  const sceneId = useSetupStore((s) => s.sceneId);
  const setScene = useSetupStore((s) => s.setScene);
  const aiStatus = useAiStatus();
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const busy = stage === 'preparing' || stage === 'sending';
  const unavailable = aiStatus.state === 'ok' && !aiStatus.status.vision;
  const r = latest?.result;
  const guess = r && r.sceneGuess !== 'unclear' ? sceneById.get(r.sceneGuess) : undefined;
  const actions = r ? environmentActions(r) : [];

  const pick = (f: File | undefined) => { if (f) void prepare(f); };

  return (
    <>
      <PageHeader title="環境分析" />
      <Page>
        <p className="text-sm leading-relaxed text-cocoa-soft">在要拍照的地方拍一張環境照（不要有人臉更好），AI 會看光線方向、背景是否雜亂，並建議景別。只送出你確認過的這一張，只這一次。</p>

        {aiStatus.state === 'unavailable' ? <p data-testid="env-unavailable" className="mt-3 rounded-2xl bg-white/70 p-3 text-xs text-cocoa-soft">沒有連上 AI 服務（離線，或這個版本沒有設定雲端），暫時不能分析。</p> : null}
        {unavailable ? <p data-testid="env-unavailable" className="mt-3 rounded-2xl bg-white/70 p-3 text-xs text-cocoa-soft">伺服器沒有設定看圖的 AI，所以不能做環境分析。</p> : null}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={busy || unavailable || aiStatus.state === 'unavailable'} onClick={() => camRef.current?.click()} className="rounded-full bg-cocoa px-4 py-3.5 font-semibold text-cream disabled:opacity-40">拍一張環境照</button>
          <button type="button" disabled={busy || unavailable || aiStatus.state === 'unavailable'} onClick={() => fileRef.current?.click()} className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-3.5 text-cocoa disabled:opacity-40">從相簿選</button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" data-testid="env-camera-input" className="hidden" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; pick(f); }} />
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" data-testid="env-file-input" className="hidden" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; pick(f); }} />

        {stage === 'preparing' ? <p role="status" className="mt-3 text-sm text-cocoa-soft">正在縮小照片…</p> : null}
        {stage === 'sending' ? <p role="status" data-testid="env-sending" className="mt-3 text-sm text-cocoa-soft">AI 分析中…</p> : null}
        {stage === 'error' && error ? (
          <div role="alert" data-testid="env-error" className="mt-3 rounded-2xl bg-blush p-3 text-sm">
            <p>{error}</p>
            <button type="button" onClick={reset} className="mt-2 rounded-full border border-cocoa/20 bg-white/70 px-4 py-1.5 text-xs">知道了</button>
          </div>
        ) : null}

        {r && latest ? (
          <section data-testid="env-result" aria-label="環境分析結果" className="mt-4 rounded-2xl bg-white/70 p-4">
            <MockBanner provider={latest.provider} />
            {r.confidence < 0.3 ? (
              <p data-testid="env-unclear" className="text-sm">AI 看不太出這張照片的環境，沒有把握給建議。換個角度、光線亮一點再拍一張試試。</p>
            ) : (
              <>
                <dl className="divide-y divide-cocoa/10">
                  <Row label="像是" value={guess ? guess.name : '無法判斷'} />
                  <Row label="光線方向" value={lightDirectionLabel[r.lightDirection]} />
                  <Row label="光線品質" value={lightQualityLabel[r.lightQuality]} />
                  <Row label="背景" value={clutterLabel[r.clutter]} />
                  <Row label="建議景別" value={recommendedShotLabel(r.recommendedShotType)} />
                </dl>
                {r.backgroundNote ? <p className="mt-2 text-sm text-cocoa-soft">{r.backgroundNote}</p> : null}
                {r.suggestions.length || actions.length ? (
                  <ul data-testid="env-suggestions" className="mt-3 list-disc space-y-1 pl-5 text-sm">
                    {r.suggestions.map((s) => <li key={s}>{s}</li>)}
                    {actions.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                ) : null}
              </>
            )}
            <p className="mt-3 text-xs text-stone">信心 {Math.round(r.confidence * 100)}%{r.lowConfidence ? '（偏低，僅供參考）' : ''}。這是 AI 的參考意見，不是標準答案。照片沒有被保存。</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {guess && guess.id !== sceneId ? (
                <button type="button" data-testid="env-apply-scene" onClick={() => setScene(guess.id)} className="rounded-full bg-cocoa px-4 py-2 text-sm font-semibold text-cream">改用「{guess.name}」場景</button>
              ) : null}
              {sceneId ? <Link to="/task" className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-2 text-sm text-cocoa">回到拍攝任務</Link> : <Link to="/scenes" className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-2 text-sm text-cocoa">選擇場景</Link>}
              <button type="button" onClick={clearLatest} className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-2 text-sm text-cocoa">清除結果</button>
            </div>
          </section>
        ) : null}

        {stage === 'confirm' && previewUrl ? (
          <Dialog
            title="送出這張環境照給 AI 分析？"
            onClose={cancel}
            actions={[
              { label: '同意並送出這一次', kind: 'primary', onClick: () => void confirm(sceneId ?? undefined) },
              { label: '取消，不送出', onClick: cancel },
            ]}
          >
            <img src={previewUrl} alt="將送出的環境照" data-testid="env-confirm-preview" className="mx-auto max-h-64 rounded-xl bg-cream-deep object-contain" />
            <ul className="mt-4 list-disc space-y-1.5 pl-5">
              <li>只送出上面這一張（已縮小，不含位置等資訊），只這一次。如果照片裡有人臉，建議取消後重拍。</li>
              <li data-testid="ai-provider-note">{note ?? '圖片經我們的伺服器轉送給 AI 供應商分析。我們不儲存圖片；供應商可能依其政策暫時保留。'}</li>
              <li>按「同意」會同時開啟「允許 AI 分析」，之後可在「隱私設定」關閉。每次送出前都會再確認。</li>
            </ul>
          </Dialog>
        ) : null}
      </Page>
    </>
  );
}
