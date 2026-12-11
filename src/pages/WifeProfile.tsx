import { Chip, Page, PageHeader } from '@/components/ui';
import { useProfileStore, type WifeProfile as Profile } from '@/stores/profileStore';
import { styles } from '@/data/styles';
import type { StyleId } from '@/types/content';
import { Link } from 'react-router-dom';

const field = 'mt-2 w-full rounded-xl border border-cocoa/15 bg-white/70 px-3 py-3 text-base';

export function WifeProfile() {
  const { profile, update } = useProfileStore();
  const toggleStyle = (id: StyleId) =>
    update({ favoriteStyles: profile.favoriteStyles.includes(id) ? profile.favoriteStyles.filter((s) => s !== id) : [...profile.favoriteStyles, id] });
  const comfort: [Profile['comfort'], string][] = [['shy', '會害羞'], ['ok', '還好'], ['confident', '很敢拍']];
  const side: [Profile['bestSide'], string][] = [['left', '左臉'], ['right', '右臉'], ['unsure', '不確定']];

  return (
    <>
      <PageHeader title="我的偏好" back={false} />
      <Page>
        <p className="text-sm leading-relaxed text-stone">這些只存在這支手機裡，用來讓之後的指導更貼近她。</p>
        <label className="mt-5 block text-sm font-semibold">她的暱稱
          <input className={field} value={profile.nickname} onChange={(e) => update({ nickname: e.target.value })} placeholder="例如：寶貝" />
        </label>
        <p className="mt-5 text-sm font-semibold">喜歡的風格</p>
        <div className="mt-2 flex flex-wrap gap-2">{styles.map((s) => <Chip key={s.id} active={profile.favoriteStyles.includes(s.id)} onClick={() => toggleStyle(s.id)}>{s.name}</Chip>)}</div>
        <p className="mt-5 text-sm font-semibold">覺得比較好看的一側</p>
        <div className="mt-2 flex gap-2">{side.map(([v, l]) => <Chip key={v} active={profile.bestSide === v} onClick={() => update({ bestSide: v })}>{l}</Chip>)}</div>
        <p className="mt-5 text-sm font-semibold">面對鏡頭的感覺</p>
        <div className="mt-2 flex gap-2">{comfort.map(([v, l]) => <Chip key={v} active={profile.comfort === v} onClick={() => update({ comfort: v })}>{l}</Chip>)}</div>
        <label className="mt-5 block text-sm font-semibold">不想被拍到的
          <input className={field} value={profile.avoid} onChange={(e) => update({ avoid: e.target.value })} placeholder="例如：仰角、雙下巴角度" />
        </label>
        <label className="mt-5 block text-sm font-semibold">其他備註
          <textarea className={`${field} min-h-24`} value={profile.notes} onChange={(e) => update({ notes: e.target.value })} />
        </label>
        <p className="mt-4 text-xs text-stone">目前這些偏好還沒有影響拍攝計畫，個人化推薦會在第 5 階段加入。</p>
        <div className="mt-6 flex gap-4 text-sm text-gold-deep"><Link to="/settings">設定</Link><Link to="/privacy">隱私</Link></div>
      </Page>
    </>
  );
}
