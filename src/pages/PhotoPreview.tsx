import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton, SecondaryButton } from '@/components/ui';
import { useCaptureStore } from '@/stores/captureStore';
import { useSetupStore } from '@/stores/setupStore';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { addPhoto, getPhotoFile, requestPersistence } from '@/services/storage/photoRepo';
import { sharePhoto } from '@/services/share';
import { cloud } from '@/services/cloud';
import { useSettingsStore } from '@/stores/settingsStore';
import type { PhotoMeta } from '@/types/photo';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { planTasks } from '@/features/coach/plan';
import { useTargetTask } from '@/hooks/useTargetTask';
import { useAiCompare } from '@/hooks/useAiCompare';
import { AiConfirmDialog, VerdictCard } from '@/components/AiCompareUi';
import { ImageViewer } from '@/components/ImageViewer';
import { TargetImageCard } from '@/components/TargetImageCard';
import { useSettingsStore as useSettings } from '@/stores/settingsStore';

export function PhotoPreview() {
  const navigate = useNavigate();
  const pending = useCaptureStore((s) => s.pending);
  const clear = useCaptureStore((s) => s.clear);
  const markShot = useSetupStore((s) => s.markShot);
  const setTaskIndex = useSetupStore((s) => s.setTaskIndex);
  const completeTask = useSetupStore((s) => s.completeTask);
  const [saved, setSaved] = useState<PhotoMeta | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [viewer, setViewer] = useState(false);

  // The photo and its context are kept after saving so the comparison still works on the saved result.
  const [shot] = useState(pending);
  const taskId = shot?.context.taskId;
  const scene = shot?.context.sceneId ? sceneById.get(shot.context.sceneId) : undefined;
  const style = shot?.context.styleId ? styleById.get(shot.context.styleId) : undefined;
  const planned = useMemo(() => (scene && style && taskId ? planTasks(scene, style).find((p) => p.task.id === taskId) : undefined), [scene, style, taskId]);
  const plan = useMemo(() => (scene && style ? planTasks(scene, style) : []), [scene, style]);
  const planIndex = taskId ? plan.findIndex((p) => p.task.id === taskId) : -1;
  const nextIndex = planIndex >= 0 && planIndex + 1 < plan.length ? planIndex + 1 : -1;
  const { task, state: targetState, ready: targetReady, imageUrl: targetUrl, retry, useApproximate } = useTargetTask(planned, scene, style);
  const compare = useAiCompare('result');
  const setTargetConsent = useSettings((s) => s.setConsentTargetGeneration);
  const photoUrl = useObjectUrl(shot?.image.data, shot?.image.mime ?? 'image/jpeg');

  // Nothing captured (e.g. page reloaded): the photo was never saved, so go back to the camera.
  if (!pending && !saved) return <Navigate to="/camera" replace />;

  const save = async () => {
    if (!pending || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      const meta = await addPhoto(pending.image, pending.context);
      if (meta.taskId) markShot(meta.taskId);
      void requestPersistence();
      // Only when the user has consented AND turned on auto-backup; a failure is recorded and shown as "not backed up".
      const st = useSettingsStore.getState();
      if (st.consentCloudBackup && st.autoBackup) cloud.backupPhoto(meta.id).catch(() => {});
      setSaved(meta);
      clear();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    const file = saved ? await getPhotoFile(saved.id) : null;
    if (!file) return;
    const r = await sharePhoto(file);
    setNote(r === 'downloaded' ? '已下載照片檔案' : r === 'shared' ? '已開啟分享' : null);
  };

  const startCompare = async () => {
    if (!shot || !targetReady) return;
    await compare.prepare({
      actual: new Blob([shot.image.data], { type: shot.image.mime }),
      target: new Blob([targetReady.image.bytes], { type: targetReady.image.mime }),
      mirrorActual: false, // the saved photo is shown exactly as saved
    });
  };
  const sendCompare = () => {
    if (!planned || !scene || !style || !targetReady) return;
    void compare.confirm({ sceneId: scene.id, styleId: style.id, shotType: planned.task.shotType, targetIsGenerated: targetReady.source === 'ai-generated' });
  };

  /** This task's photo is saved: mark the task done and open the next one (or the plan, after the last). */
  const nextTask = () => {
    if (taskId) completeTask(taskId);
    if (nextIndex >= 0) { setTaskIndex(nextIndex); navigate('/task'); } else navigate('/plan');
  };

  const retake = () => {
    clear();
    navigate('/camera', { replace: true });
  };

  return (
    <>
      <PageHeader title={saved ? '已儲存' : '看看這張'} back={false} />
      <Page>
        {photoUrl ? <img src={photoUrl} alt="剛拍的照片" data-testid="preview-image" className="w-full rounded-2xl bg-cream-deep" /> : <div className="aspect-[3/4] w-full rounded-2xl bg-cream-deep" />}
        {task && planned ? (
          <section className="mt-6" aria-label="和目標照片比較" data-testid="compare-section">
            <h2 className="font-display text-lg font-semibold">和目標照片比較</h2>
            {targetReady && targetUrl ? (
              <div className="mt-2 flex gap-3">
                <button type="button" onClick={() => setViewer(true)} aria-label="放大目標照片" className="flex-1 text-center">
                  <img src={targetUrl} alt="目標照片" data-testid="compare-target" className="aspect-[3/4] w-full rounded-xl bg-cream-deep object-contain" />
                  <span className="mt-1 block text-xs text-stone">目標</span>
                </button>
                <div className="flex-1 text-center">
                  {photoUrl ? <img src={photoUrl} alt="實拍照片" data-testid="compare-actual" className="aspect-[3/4] w-full rounded-xl bg-cream-deep object-contain" /> : <div className="aspect-[3/4] w-full rounded-xl bg-cream-deep" />}
                  <span className="mt-1 block text-xs text-stone">實拍</span>
                </div>
              </div>
            ) : (
              <div className="mt-2"><TargetImageCard task={task} state={targetState} imageUrl={targetUrl} onRetry={retry} onUseApproximate={useApproximate} onAllowGeneration={() => { setTargetConsent(true); retry(); }} /></div>
            )}

            {targetReady ? (
              <>
                <p className="mt-3 text-xs leading-relaxed text-stone">AI 會比較構圖、姿勢、光線的概念差異，不是逐像素比對。只在你按下按鈕、確認要送出的兩張圖之後才會上傳。</p>
                {compare.data ? (
                  <div className="mt-3 space-y-3">
                    <VerdictCard result={compare.data.result} provider={compare.data.provider} />
                    {compare.data.result.retouchSuggestions.length ? (
                      <div className="rounded-2xl bg-white/70 p-4" data-testid="retouch-suggestions">
                        <p className="text-sm font-semibold text-gold-deep">修圖建議</p>
                        <ul className="mt-1 space-y-1 text-sm">{compare.data.result.retouchSuggestions.map((r) => <li key={r.kind}>{r.note}</li>)}</ul>
                      </div>
                    ) : null}
                    <div className="space-y-2">
                      <SecondaryButton onClick={() => navigate('/beauty', { state: { suggestions: compare.data!.result.retouchSuggestions, verdict: compare.data!.result.verdict } })}>前往 AI Beauty Studio</SecondaryButton>
                      <button type="button" onClick={compare.clear} className="w-full text-center text-xs text-stone">關閉比較結果</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    <SecondaryButton onClick={() => void startCompare()}>{compare.stage === 'preparing' ? '準備中…' : 'AI 比較這張照片'}</SecondaryButton>
                    {compare.stage === 'error' && compare.error ? <p role="alert" className="rounded-xl bg-blush-soft p-3 text-sm">{compare.error}</p> : null}
                    <SecondaryButton onClick={() => navigate('/beauty', { state: { suggestions: [], verdict: 'unclear' } })}>前往 AI Beauty Studio</SecondaryButton>
                  </div>
                )}
              </>
            ) : null}
            {viewer && targetUrl ? <ImageViewer src={targetUrl} alt="目標照片" onClose={() => setViewer(false)} /> : null}
          </section>
        ) : null}
        {failed ? <p role="alert" className="mt-3 rounded-xl bg-blush-soft p-3 text-sm">儲存失敗，可能是手機儲存空間不足。照片還在這一頁，可以再試一次。</p> : null}
        {saved ? (
          <>
            <p className="mt-4 text-sm text-cocoa-soft">已存在這支手機裡，沒有上傳。想存到「照片」App，請按分享，再選「儲存影像」。</p>
            {note ? <p className="mt-2 text-sm text-gold-deep">{note}</p> : null}
            <div className="mt-5 space-y-3">
              {planIndex >= 0 ? (
                <PrimaryButton onClick={nextTask}>{nextIndex >= 0 ? `下一個任務（${nextIndex + 1} / ${plan.length}）` : '完成，回到拍攝計畫'}</PrimaryButton>
              ) : null}
              {planIndex >= 0 ? <SecondaryButton to="/camera">這個任務再拍一張</SecondaryButton> : <PrimaryButton to="/camera">繼續拍</PrimaryButton>}
              <SecondaryButton onClick={share}>分享 / 存到照片 App</SecondaryButton>
              <SecondaryButton to="/gallery">看我的美照</SecondaryButton>
            </div>
          </>
        ) : (
          <div className="mt-5 space-y-3">
            <PrimaryButton onClick={save} disabled={saving}>{saving ? '儲存中…' : '儲存'}</PrimaryButton>
            <SecondaryButton onClick={retake}>重拍</SecondaryButton>
            <p className="text-center text-xs text-stone">還沒儲存的照片，離開這一頁就會消失。</p>
          </div>
        )}
        <p className="mt-6 text-center text-xs"><Link to="/" className="text-gold-deep">回首頁</Link></p>
      </Page>
      {(compare.stage === 'confirm' || compare.stage === 'sending') && compare.preview ? (
        <AiConfirmDialog preview={compare.preview} kind="result" note={compare.note} busy={compare.stage === 'sending'} onConfirm={sendCompare} onCancel={compare.cancel} />
      ) : null}
    </>
  );
}
