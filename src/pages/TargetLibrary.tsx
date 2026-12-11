import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Page, PageHeader } from '@/components/ui';
import { ImageViewer } from '@/components/ImageViewer';
import { PromptDialog } from '@/components/PromptDialog';
import { imageProviderLabel, useAiStatus } from '@/hooks/useAiStatus';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { planTasks, type PlannedTask } from '@/features/coach/plan';
import { runBatch, type BatchProgress, type BatchResult, type BatchStop } from '@/features/target/batch';
import { buildShootingTask, targetRequestFor, taskKey } from '@/features/target/buildTask';
import { importProblemText } from '@/features/target/importFile';
import { failureText, sourceLabel } from '@/features/target/labels';
import type { TargetState } from '@/features/target/types';
import { importPhoto } from '@/services/target/importPhoto';
import { sleep, userTargetStore } from '@/services/target/browser';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSetupStore } from '@/stores/setupStore';
import { useTargetStore } from '@/stores/targetStore';
import type { Scene, StyleDef } from '@/types/content';
import { buildTargetPrompt } from '../../supabase/functions/ai/targetPrompt';
import { targetAttrsSchema } from '../../supabase/functions/ai/target';

const stopText: Record<BatchStop, string> = {
  consent: '還沒有允許產生目標照片。',
  'not-configured': '伺服器沒有設定圖片來源。',
  network: '連不上網路，已停止。',
  'daily-cap': '今天的生成上限已到，已停止。明天再試。',
  quota: 'AI 圖片服務的（免費）額度用完了，已停止。明天再試，或用「複製提示詞」自己出圖後匯入。',
  cancelled: '已取消。',
};

interface Item {
  planned: PlannedTask;
  key: string;
  req: ReturnType<typeof targetRequestFor>;
}

const IDLE: TargetState = { status: 'idle' };

function RowThumb({ state, title, onOpen }: { state: TargetState; title: string; onOpen: () => void }) {
  const ready = state.status === 'ready' ? state : null;
  const url = useObjectUrl(ready?.image.bytes, ready?.image.mime ?? 'image/jpeg');
  if (!ready || !url) {
    return (
      <div className="grid h-24 w-16 shrink-0 place-items-center rounded-xl bg-cream-deep text-center text-[10px] text-stone">
        {state.status === 'generating' ? <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-gold-deep/30 border-t-gold-deep" /> : '無圖'}
      </div>
    );
  }
  return (
    <button type="button" onClick={onOpen} aria-label={`放大「${title}」的範例照片`} className="h-24 w-16 shrink-0 overflow-hidden rounded-xl bg-cream-deep">
      <img src={url} alt={`${title}的範例照片`} data-testid="row-image" className="h-full w-full object-cover" />
    </button>
  );
}

function Row({ item, scene, style, state, consent, canGenerate, busy, onGenerate, onImported, onRemoved }: {
  item: Item; scene: Scene; style: StyleDef; state: TargetState; consent: boolean; canGenerate: boolean; busy: boolean;
  onGenerate: () => void; onImported: () => void; onRemoved: () => void;
}) {
  const { planned } = item;
  const title = planned.task.title;
  const [promptOpen, setPromptOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ready = state.status === 'ready' ? state : null;
  const url = useObjectUrl(ready?.image.bytes, ready?.image.mime ?? 'image/jpeg');
  const prompt = useMemo(() => {
    const a = targetAttrsSchema.safeParse(item.req.attrs); // the same closed vocabulary the server enforces
    return a.success ? buildTargetPrompt(a.data) : '';
  }, [item.req.attrs]);
  const task = buildShootingTask(planned, scene, style, state);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setImporting(true);
    const r = await importPhoto(item.key, file);
    setImporting(false);
    if (r.ok) onImported();
    else setProblem(importProblemText[r.problem]);
  };
  const remove = async () => {
    await userTargetStore.delete(item.key);
    onRemoved();
  };

  let status: string;
  if (ready) status = sourceLabel[ready.source];
  else if (state.status === 'generating') status = state.phase === 'cloud' ? '正在產生…' : '查看中…';
  else if (state.status === 'failed' && state.reason !== 'not-generated' && state.reason !== 'consent') status = failureText[state.reason].title;
  else status = '還沒有範例照片';

  return (
    <li data-testid="target-row" data-status={ready ? 'ready' : state.status === 'generating' ? 'generating' : 'missing'} data-source={ready?.source ?? ''} className="rounded-2xl bg-white/70 p-3">
      <div className="flex gap-3">
        <RowThumb state={state} title={title} onOpen={() => setViewOpen(true)} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          <p className="text-xs text-gold-deep">{planned.pose.name}</p>
          <p data-testid="row-status" className="mt-1 text-xs text-cocoa-soft">{status}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!ready ? (
          <button type="button" disabled={!canGenerate || busy || state.status === 'generating'} onClick={onGenerate} className="rounded-full bg-cocoa px-4 py-2 text-sm font-semibold text-cream disabled:opacity-40">
            {state.status === 'failed' && state.reason !== 'not-generated' && state.reason !== 'consent' ? '重試產生' : 'AI 產生'}
          </button>
        ) : null}
        <button type="button" onClick={() => setPromptOpen(true)} className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-2 text-sm text-cocoa">複製提示詞</button>
        <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-2 text-sm text-cocoa disabled:opacity-40">
          {importing ? '匯入中…' : ready?.source === 'user-imported' ? '換一張' : '匯入照片'}
        </button>
        {ready?.source === 'user-imported' ? <button type="button" onClick={remove} className="rounded-full border border-cocoa/20 bg-white/60 px-4 py-2 text-sm text-[#8a3b2e]">移除匯入的照片</button> : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          data-testid="import-input"
          aria-label={`匯入「${title}」的照片`}
          className="hidden"
          onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void onPick(f); }}
        />
      </div>
      {!consent && !ready ? <p className="mt-2 text-xs text-stone">要先在上面允許，才能用 AI 產生。</p> : null}
      {problem ? <p role="alert" data-testid="import-problem" className="mt-2 text-xs text-[#8a3b2e]">{problem}</p> : null}
      {promptOpen ? <PromptDialog title={title} prompt={prompt} onClose={() => setPromptOpen(false)} /> : null}
      {viewOpen && url ? <ImageViewer src={url} alt={`${task.title}的範例照片`} onClose={() => setViewOpen(false)} /> : null}
    </li>
  );
}

/** Sample (reference) photos for every task of the chosen scene and style: see, generate, copy a prompt, import, enlarge, remove. */
export function TargetLibrary() {
  const { sceneId, styleId } = useSetupStore();
  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;
  const consent = useSettingsStore((s) => s.consentTargetGeneration);
  const setConsent = useSettingsStore((s) => s.setConsentTargetGeneration);
  const states = useTargetStore((s) => s.states);
  const load = useTargetStore((s) => s.load);
  const forget = useTargetStore((s) => s.forget);
  const aiStatus = useAiStatus();

  const items: Item[] = useMemo(
    () => (scene && style ? planTasks(scene, style).map((planned) => ({ planned, key: taskKey(scene, style, planned.task.id), req: targetRequestFor(planned, scene, style) })) : []),
    [scene, style],
  );

  // Look on this device only (library, own photo, saved copy). Nothing is requested from the server by merely opening the page.
  useEffect(() => {
    for (const it of items) void load(it.key, { attrs: it.req.attrs, key: it.req.key, query: it.req.query, taskKey: it.key, localOnly: true });
  }, [items, load]);

  const stateOf = useCallback((key: string): TargetState => states[key] ?? IDLE, [states]);
  const isReady = useCallback((key: string) => useTargetStore.getState().states[key]?.status === 'ready', []);

  const generateFull = useCallback((it: Item) => load(it.key, { attrs: it.req.attrs, key: it.req.key, query: it.req.query, taskKey: it.key }), [load]);
  const reloadLocal = useCallback((it: Item) => {
    forget(it.key);
    void load(it.key, { attrs: it.req.attrs, key: it.req.key, query: it.req.query, taskKey: it.key, localOnly: true });
  }, [forget, load]);

  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [result, setResult] = useState<BatchResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  const running = !!progress && !result;
  useEffect(() => () => abort.current?.abort(), []);

  const generationAvailable = aiStatus.state === 'ok' && aiStatus.status.imageGeneration;
  const missing = items.filter((it) => states[it.key]?.status !== 'ready').length;
  const lookingUp = items.some((it) => states[it.key]?.status === 'generating' || !states[it.key]);

  const startBatch = async () => {
    abort.current = new AbortController();
    setResult(null);
    setProgress({ total: items.length, done: 0, current: null, generated: 0, failed: [] });
    const r = await runBatch(
      items.map((it) => ({
        key: it.key,
        isReady: () => isReady(it.key),
        run: async () => {
          await generateFull(it);
          const st = useTargetStore.getState().states[it.key];
          if (st?.status === 'ready') return { status: 'ready' as const };
          if (st?.status === 'failed') return { status: 'failed' as const, reason: st.reason };
          return { status: 'other' as const };
        },
      })),
      { signal: abort.current.signal, sleep: (ms) => sleep(ms, abort.current?.signal).catch(() => {}), onProgress: setProgress },
    );
    setResult(r);
  };

  if (!scene || !style) return <Navigate to="/scenes" replace />;

  return (
    <>
      <PageHeader title="範例照片" />
      <Page>
        <p className="text-sm text-cocoa-soft">{scene.name}・{style.name}・共 {items.length} 個任務</p>
        <p className="mt-1 text-xs leading-relaxed text-stone">每個任務都需要一張真的圖片當目標。可以讓 AI 產生，或複製提示詞到你自己的 Gemini／ChatGPT 出圖後匯入。AI 產生的是示意圖，不是真實拍攝的照片。</p>

        <section aria-label="出圖來源" data-testid="provider-line" className="mt-3 rounded-2xl bg-white/70 p-3 text-xs leading-relaxed text-cocoa-soft">
          {aiStatus.state === 'loading' ? '正在確認伺服器的出圖來源…'
            : aiStatus.state === 'unavailable' ? '沒有連上 AI 服務（離線，或這個版本沒有設定雲端）。你仍然可以複製提示詞並匯入自己的照片。'
            : aiStatus.status.imageGeneration ? <>目前的 AI 出圖來源：<strong>{imageProviderLabel[aiStatus.status.imageProvider]}</strong>。{aiStatus.status.imageNote ?? ''}</>
            : '伺服器沒有設定圖片來源，所以不能用 AI 產生。請用「複製提示詞 → 匯入照片」。'}
        </section>

        {!consent ? (
          <section data-testid="batch-consent" className="mt-3 rounded-2xl bg-white/70 p-4">
            <p className="font-semibold">允許用 AI 產生目標照片？</p>
            <p className="mt-1 text-sm leading-relaxed text-cocoa-soft">只會送出<strong>場景、風格、姿勢的代號</strong>，不會上傳你們的任何照片。之後可在「隱私設定」關閉。</p>
            <button type="button" onClick={() => setConsent(true)} className="mt-3 w-full rounded-full bg-cocoa px-6 py-3 font-semibold text-cream">允許</button>
          </section>
        ) : null}

        <div className="mt-3 space-y-2">
          <button
            type="button"
            data-testid="batch-start"
            disabled={!consent || !generationAvailable || running || missing === 0 || lookingUp}
            onClick={() => void startBatch()}
            className="w-full rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream disabled:opacity-40"
          >
            {missing === 0 ? '全部任務都有範例照片了' : `產生缺少的 ${missing} 張`}
          </button>
          {running ? (
            <div data-testid="batch-progress" role="status">
              <progress className="h-2 w-full" max={progress.total} value={progress.done} aria-label="產生進度" />
              <p className="mt-1 text-xs text-cocoa-soft">{progress.done} / {progress.total}・已產生 {progress.generated} 張{progress.failed.length ? `・失敗 ${progress.failed.length}` : ''}（一次一張，每張約 10–60 秒）</p>
              <button type="button" onClick={() => abort.current?.abort()} className="mt-2 w-full rounded-full border border-cocoa/20 bg-white/60 px-6 py-2.5 text-sm text-cocoa">取消</button>
            </div>
          ) : null}
          {result ? (
            <p data-testid="batch-summary" role="status" className="rounded-2xl bg-white/70 p-3 text-sm">
              {result.stopped ? stopText[result.stopped] + ' ' : '完成。'}已產生 {result.generated} 張{result.failed.length ? `，${result.failed.length} 張沒成功（可以單獨重試）` : ''}。
            </p>
          ) : null}
        </div>

        <ul className="mt-4 space-y-3" aria-label="各任務的範例照片">
          {items.map((it) => (
            <Row
              key={it.key}
              item={it}
              scene={scene}
              style={style}
              state={stateOf(it.key)}
              consent={consent}
              canGenerate={consent && generationAvailable}
              busy={running}
              onGenerate={() => void generateFull(it)}
              onImported={() => reloadLocal(it)}
              onRemoved={() => reloadLocal(it)}
            />
          ))}
        </ul>
      </Page>
    </>
  );
}
