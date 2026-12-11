import { Link, Navigate } from 'react-router-dom';
import { Chip, Page, PageHeader, PrimaryButton, SecondaryButton } from '@/components/ui';
import { goalLabels, useSetupStore, type ShootingGoal } from '@/stores/setupStore';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';

export function ShootingSetup() {
  const { sceneId, styleId, goal, setGoal } = useSetupStore();
  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;
  if (!scene) return <Navigate to="/scenes" replace />;
  if (!style) return <Navigate to="/styles" replace />;

  return (
    <>
      <PageHeader title="確認拍攝設定" />
      <Page>
        <div className="space-y-3">
          <Link to="/scenes" className="flex items-center justify-between rounded-2xl bg-white/70 p-4">
            <span><span className="block text-sm text-stone">場景</span><span className="font-display text-lg font-semibold">{scene.name}</span></span>
            <span className="text-sm text-gold-deep">更換</span>
          </Link>
          <Link to="/styles" className="flex items-center justify-between rounded-2xl bg-white/70 p-4">
            <span><span className="block text-sm text-stone">風格</span><span className="font-display text-lg font-semibold">{style.name}</span></span>
            <span className="text-sm text-gold-deep">更換</span>
          </Link>
        </div>
        <p className="mt-6 text-sm text-stone">這次想拍什麼？</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(goalLabels) as ShootingGoal[]).map((g) => (
            <Chip key={g} active={goal === g} onClick={() => setGoal(g)}>{goalLabels[g]}</Chip>
          ))}
        </div>
        <div className="mt-6 rounded-2xl bg-white/70 p-4">
          <p className="font-semibold">場景小提醒</p>
          <ul className="mt-2 space-y-1.5 text-sm text-cocoa-soft">{scene.tips.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
        <div className="mt-8 space-y-3">
          <PrimaryButton to="/plan">產生拍攝計畫</PrimaryButton>
          <SecondaryButton to="/environment">環境分析（AI 看光線與背景）</SecondaryButton>
        </div>
      </Page>
    </>
  );
}
