import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton, SecondaryButton } from '@/components/ui';
import { useSetupStore } from '@/stores/setupStore';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { planTasks } from '@/features/coach/plan';
import { buildInstructions } from '@/features/coach/instructions';

const targetLabel = { husband: '老公', wife: '老婆', both: '兩個人' } as const;

export function PoseCoach() {
  const navigate = useNavigate();
  const { sceneId, styleId, taskIndex, setTaskIndex, completeTask } = useSetupStore();
  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;
  const [step, setStep] = useState(0);

  const plan = useMemo(() => (scene && style ? planTasks(scene, style) : []), [scene, style]);
  const current = plan[taskIndex];
  const steps = useMemo(() => (current && scene && style ? buildInstructions(current.pose, style, scene) : []), [current, scene, style]);

  if (!scene || !style) return <Navigate to="/scenes" replace />;
  if (!current) return <Navigate to="/plan" replace />;

  const ins = steps[step];
  const last = step === steps.length - 1;

  const finishTask = () => {
    completeTask(current.task.id);
    if (taskIndex + 1 < plan.length) { setTaskIndex(taskIndex + 1); setStep(0); } else navigate('/plan');
  };

  return (
    <>
      <PageHeader title={current.task.title} />
      <Page>
        <div className="flex gap-4">
          <img src={current.pose.reference_image} alt={`${current.pose.name}示意圖`} className="w-28 shrink-0 rounded-2xl bg-cream-deep" />
          <div>
            <p className="font-display text-lg font-semibold">{current.pose.name}</p>
            <p className="mt-1 text-sm leading-relaxed text-cocoa-soft">{current.pose.description}</p>
          </div>
        </div>

        <div className="frame mt-6 rounded-3xl bg-white/70 p-6" aria-live="polite">
          <p className="text-sm text-gold-deep">給{targetLabel[ins.target]}</p>
          <p className="mt-1 font-display text-xl font-semibold">{ins.title}</p>
          <p className="mt-3 text-[17px] leading-relaxed">{ins.instruction}</p>
          <p className="mt-4 text-xs text-stone">第 {step + 1} 步，共 {steps.length} 步</p>
          <div className="frame-b h-2" />
        </div>

        <div className="mt-6 space-y-3">
          {last ? (
            <PrimaryButton onClick={finishTask}>{taskIndex + 1 < plan.length ? '指導完成，下一個任務' : '全部任務完成'}</PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => setStep(step + 1)}>好了，下一步</PrimaryButton>
          )}
          {step > 0 ? <SecondaryButton onClick={() => setStep(step - 1)}>上一步</SecondaryButton> : null}
          <SecondaryButton to="/camera">開啟相機拍這張</SecondaryButton>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-stone">這些指導來自內建的姿勢與風格資料，還不會看你們現場的畫面（AI 分析在後續階段）。</p>
      </Page>
    </>
  );
}
