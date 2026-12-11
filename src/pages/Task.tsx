import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton, SecondaryButton } from '@/components/ui';
import { TargetImageCard } from '@/components/TargetImageCard';
import { CameraPositionDiagram } from '@/components/CameraPositionDiagram';
import { ImageViewer } from '@/components/ImageViewer';
import { useTargetTask } from '@/hooks/useTargetTask';
import { useSetupStore } from '@/stores/setupStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { planTasks } from '@/features/coach/plan';
import { isReady } from '@/features/target/types';
import { environmentActions } from '@/features/environment/describe';
import { useEnvironmentStore } from '@/stores/environmentStore';

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

/** One task: the target photo first, then what each person does. Shooting starts only when a real target photo exists. */
export function TaskScreen() {
  const navigate = useNavigate();
  const { sceneId, styleId, taskIndex, setTaskIndex } = useSetupStore();
  const setConsent = useSettingsStore((s) => s.setConsentTargetGeneration);
  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;
  const plan = useMemo(() => (scene && style ? planTasks(scene, style) : []), [scene, style]);
  const planned = plan[taskIndex];
  const { task, state, imageUrl, retry, useApproximate } = useTargetTask(planned, scene, style);
  const [poseOpen, setPoseOpen] = useState(false);
  const env = useEnvironmentStore((s) => s.latest);

  if (!scene || !style) return <Navigate to="/scenes" replace />;
  if (!planned || !task) return <Navigate to="/plan" replace />;

  const ready = isReady(task);
  const allow = () => { setConsent(true); retry(); };

  return (
    <>
      <PageHeader title={task.title} />
      <Page>
        <p className="mb-3 text-xs text-stone">任務 {taskIndex + 1} / {plan.length}・難度 <span aria-label={`難度 ${task.difficulty} / 3`}>{stars(task.difficulty)}</span></p>

        <TargetImageCard task={task} state={state} imageUrl={imageUrl} onRetry={retry} onUseApproximate={useApproximate} onAllowGeneration={allow} />

        {env && env.result.confidence >= 0.3 && env.result.sceneGuess === scene.id ? (
          <section data-testid="task-env-tips" className="mt-5 rounded-2xl bg-white/70 p-4" aria-label="這個地點的光線與背景">
            <p className="text-sm font-semibold text-gold-deep">這個地點（來自環境分析）{env.provider === 'mock' ? '・示範文字' : ''}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {[...env.result.suggestions, ...environmentActions(env.result)].map((t) => <li key={t}>{t}</li>)}
            </ul>
          </section>
        ) : null}

        <section className="mt-5 rounded-2xl bg-white/70 p-4" aria-label="風格說明">
          <p className="text-sm font-semibold text-gold-deep">{style.name}・預期成果</p>
          <p className="mt-1 text-sm leading-relaxed">{task.expectedResult}</p>
          <dl className="mt-3 space-y-1.5 text-sm text-cocoa-soft">
            <div><dt className="inline font-semibold text-cocoa">構圖：</dt><dd className="inline">{task.compositionTips}</dd></div>
            <div><dt className="inline font-semibold text-cocoa">光線：</dt><dd className="inline">{task.lightingTips}</dd></div>
          </dl>
        </section>

        <section className="mt-5" aria-label="老婆的姿勢">
          <h2 className="font-display text-lg font-semibold">老婆：姿勢參考</h2>
          <div className="mt-2 flex gap-4">
            <button type="button" onClick={() => setPoseOpen(true)} aria-label="放大姿勢示意圖" className="w-28 shrink-0 overflow-hidden rounded-2xl bg-cream-deep">
              <img src={task.poseReference} alt={`${planned.pose.name}示意圖`} className="w-full" />
            </button>
            <ul className="space-y-1.5 text-sm leading-relaxed">
              {task.wifeInstructions.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </div>
          <p className="mt-1 text-xs text-stone">姿勢示意圖是依姿勢資料畫的線稿，不是照片。</p>
          {poseOpen ? <ImageViewer src={task.poseReference} alt={`${planned.pose.name}示意圖`} onClose={() => setPoseOpen(false)} /> : null}
        </section>

        <section className="mt-5" aria-label="老公的機位">
          <h2 className="font-display text-lg font-semibold">老公：機位與拍法</h2>
          <div className="mt-2"><CameraPositionDiagram spec={task.cameraPositionDiagram} /></div>
          <ul className="mt-3 space-y-1.5 text-sm leading-relaxed">
            {task.husbandInstructions.map((t) => <li key={t}>{t}</li>)}
          </ul>
          <ul className="mt-3 space-y-1 text-sm text-cocoa-soft">
            {task.cameraSettings.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold" />{t}</li>)}
          </ul>
        </section>

        <div className="mt-7 space-y-3">
          <PrimaryButton disabled={!ready} onClick={() => navigate('/camera')}>開始拍攝</PrimaryButton>
          {!ready ? <p data-testid="start-blocked" className="text-center text-xs text-stone">要有真的目標照片才能開始拍攝。</p> : null}
          <SecondaryButton to="/pose-coach">看逐步指導</SecondaryButton>
          <Link to="/targets" data-testid="to-targets" className="block text-center text-sm text-cocoa-soft underline">管理範例照片：匯入自己的、複製提示詞</Link>
          <div className="flex gap-3">
            <button type="button" disabled={taskIndex === 0} onClick={() => setTaskIndex(taskIndex - 1)} className="flex-1 rounded-full border border-cocoa/15 py-3 text-sm text-cocoa-soft disabled:opacity-30">上一個任務</button>
            <button type="button" disabled={taskIndex + 1 >= plan.length} onClick={() => setTaskIndex(taskIndex + 1)} className="flex-1 rounded-full border border-cocoa/15 py-3 text-sm text-cocoa-soft disabled:opacity-30">下一個任務</button>
          </div>
        </div>
      </Page>
    </>
  );
}
