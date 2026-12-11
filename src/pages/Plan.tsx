import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton } from '@/components/ui';
import { useSetupStore } from '@/stores/setupStore';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { planTasks } from '@/features/coach/plan';
import { shotLabel } from '@/features/coach/labels';

export function ShootingPlan() {
  const navigate = useNavigate();
  const { sceneId, styleId, confirmedTaskIds, shotTaskIds, setTaskIndex } = useSetupStore();
  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;
  if (!scene || !style) return <Navigate to="/scenes" replace />;
  const plan = planTasks(scene, style);
  const nextIndex = Math.max(0, plan.findIndex((p) => !confirmedTaskIds.includes(p.task.id)));

  const open = (i: number) => { setTaskIndex(i); navigate('/task'); };

  return (
    <>
      <PageHeader title={`${scene.name}・${style.name}`} />
      <Page>
        <p className="mb-4 text-sm leading-relaxed text-stone">這份清單來自內建的場景與姿勢資料，依風格排序，不是 AI 針對現場產生的。點進任務可以看目標照片。</p>
        <ul className="space-y-2.5">
          {plan.map((p, i) => {
            const done = confirmedTaskIds.includes(p.task.id);
            return (
              <li key={p.task.id}>
                <button type="button" onClick={() => open(i)} className="flex w-full items-center gap-3 rounded-2xl bg-white/70 p-3 text-left active:bg-white">
                  <img src={p.pose.reference_image} alt="" className="h-16 w-10 shrink-0 rounded-lg bg-cream-deep" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{p.task.title}</span>
                    <span className="block truncate text-sm text-stone">{p.task.goal}</span>
                    <span className="block text-xs text-gold-deep">{p.pose.name}・{shotLabel[p.task.shotType]}</span>
                  </span>
                  {shotTaskIds.includes(p.task.id) ? <span className="shrink-0 text-xs text-gold-deep">已拍</span> : done ? <span className="shrink-0 text-xs text-gold-deep">已指導</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-6"><PrimaryButton onClick={() => open(nextIndex)}>{confirmedTaskIds.length ? '繼續下一個任務' : '開始第一個任務'}</PrimaryButton></div>
        <Link to="/targets" className="mt-3 block rounded-full border border-cocoa/20 bg-white/60 px-6 py-3 text-center text-sm text-cocoa">管理範例照片（一次產生、匯入自己的）</Link>
      </Page>
    </>
  );
}
