import { useMemo, useState } from 'react';
import { Chip, Page, PageHeader } from '@/components/ui';
import { PoseCard, PoseDetail } from '@/components/PoseViews';
import { poses, poseCategoryLabels } from '@/data/poses';
import { scenes } from '@/data/scenes';
import type { Pose, PoseCategory, SceneId } from '@/types/content';

export function Guide() {
  const [tab, setTab] = useState<'poses' | 'scenes'>('poses');
  const [cat, setCat] = useState<PoseCategory | 'all'>('all');
  const [sceneFilter, setSceneFilter] = useState<SceneId | 'all'>('all');
  const [open, setOpen] = useState<Pose | null>(null);
  const [sceneOpen, setSceneOpen] = useState<SceneId | null>(null);

  const list = useMemo(
    () => poses.filter((p) => (cat === 'all' || p.category === cat) && (sceneFilter === 'all' || p.suitable_scenes.includes(sceneFilter))),
    [cat, sceneFilter],
  );

  return (
    <>
      <PageHeader title="拍攝攻略" back={false} />
      <Page>
        <div className="flex gap-2">
          <Chip active={tab === 'poses'} onClick={() => setTab('poses')}>姿勢庫</Chip>
          <Chip active={tab === 'scenes'} onClick={() => setTab('scenes')}>場景任務</Chip>
        </div>

        {tab === 'poses' ? (
          <>
            <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="姿勢分類">
              <Chip active={cat === 'all'} onClick={() => setCat('all')}>全部</Chip>
              {(Object.keys(poseCategoryLabels) as PoseCategory[]).map((c) => (
                <Chip key={c} active={cat === c} onClick={() => setCat(c)}>{poseCategoryLabels[c]}</Chip>
              ))}
            </div>
            <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="場景篩選">
              <Chip active={sceneFilter === 'all'} onClick={() => setSceneFilter('all')}>所有場景</Chip>
              {scenes.map((s) => <Chip key={s.id} active={sceneFilter === s.id} onClick={() => setSceneFilter(s.id)}>{s.name}</Chip>)}
            </div>
            <p className="mt-4 text-sm text-stone">{list.length} 種姿勢</p>
            {list.length === 0 ? (
              <p className="mt-6 rounded-2xl bg-white/70 p-4 text-sm">這個組合沒有姿勢，換一個分類或場景試試。</p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {list.map((p) => <PoseCard key={p.pose_id} pose={p} onOpen={setOpen} />)}
              </div>
            )}
          </>
        ) : (
          <div className="mt-4 space-y-3">
            {scenes.map((s) => (
              <div key={s.id} className="rounded-2xl bg-white/70">
                <button type="button" aria-expanded={sceneOpen === s.id} onClick={() => setSceneOpen(sceneOpen === s.id ? null : s.id)} className="flex w-full items-center justify-between p-4 text-left">
                  <span><span className="block font-display text-lg font-semibold">{s.name}</span><span className="text-sm text-stone">{s.tasks.length} 個任務</span></span>
                  <span aria-hidden className="text-stone">{sceneOpen === s.id ? '－' : '＋'}</span>
                </button>
                {sceneOpen === s.id ? (
                  <ul className="space-y-2 border-t border-cocoa/10 p-4 pt-3 text-sm">
                    {s.tasks.map((t) => <li key={t.id}><span className="font-semibold">{t.title}</span><span className="text-stone">：{t.goal}</span></li>)}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Page>
      {open ? <PoseDetail pose={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
