import { useNavigate } from 'react-router-dom';
import { Page, PageHeader } from '@/components/ui';
import { scenes } from '@/data/scenes';
import { styles } from '@/data/styles';
import { useSetupStore } from '@/stores/setupStore';

export function SceneSelection() {
  const navigate = useNavigate();
  const { sceneId, setScene } = useSetupStore();
  return (
    <>
      <PageHeader title="你們現在在哪？" />
      <Page>
        <div className="grid grid-cols-2 gap-3">
          {scenes.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={sceneId === s.id}
              onClick={() => { setScene(s.id); navigate('/styles'); }}
              className={`rounded-2xl p-4 text-left active:bg-white ${sceneId === s.id ? 'bg-white ring-2 ring-gold' : 'bg-white/70'}`}
            >
              <p className="font-display text-lg font-semibold">{s.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-stone">{s.tagline}</p>
              <p className="mt-3 text-xs text-gold-deep">{s.tasks.length} 個拍攝任務</p>
            </button>
          ))}
        </div>
      </Page>
    </>
  );
}

export function StyleSelection() {
  const navigate = useNavigate();
  const { sceneId, styleId, setStyle } = useSetupStore();
  return (
    <>
      <PageHeader title="想拍成什麼感覺？" />
      <Page>
        {!sceneId ? <p className="mb-3 rounded-xl bg-blush-soft p-3 text-sm">還沒選場景，先到上一頁選一個。</p> : null}
        <div className="space-y-3">
          {styles.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={styleId === s.id}
              onClick={() => { setStyle(s.id); navigate('/setup'); }}
              className={`flex w-full gap-4 rounded-2xl p-3 text-left active:bg-white ${styleId === s.id ? 'bg-white ring-2 ring-gold' : 'bg-white/70'}`}
            >
              <span aria-hidden className="h-20 w-16 shrink-0 rounded-xl" style={{ background: `linear-gradient(160deg, ${s.swatch[0]}, ${s.swatch[1]})` }} />
              <span>
                <span className="block font-display text-lg font-semibold">{s.name}</span>
                <span className="mt-0.5 block text-sm text-stone">{s.mood}</span>
                <span className="mt-1 block text-xs leading-relaxed text-cocoa-soft">光線：{s.lighting}</span>
              </span>
            </button>
          ))}
        </div>
      </Page>
    </>
  );
}
