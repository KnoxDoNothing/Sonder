import { Link } from 'react-router-dom';
import { PrimaryButton, SecondaryButton } from '@/components/ui';
import { useSetupStore } from '@/stores/setupStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { poses } from '@/data/poses';
import { InstallHint } from '@/components/InstallHint';

export function Home() {
  const { sceneId, styleId } = useSetupStore();
  const { introSeen, markIntroSeen } = useSettingsStore();
  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;

  return (
    <div className="safe-top mx-auto max-w-md px-4 pb-28 pt-6">
      <p className="pt-2 font-display text-base tracking-wide text-gold-deep">WifeShot</p>
      <div className="frame mt-3 overflow-hidden rounded-[28px] bg-gradient-to-b from-blush-soft to-cream-deep px-6 pb-8 pt-12">
        <h1 className="font-display text-[28px] font-semibold leading-[1.35]">讓不會拍照的老公，<br />也能把老婆拍成女主角。</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-cocoa-soft">選好場景和風格，一次一個指令，告訴你誰該站哪、手機放多高。</p>
        <div className="mt-8"><PrimaryButton to="/scenes">開始 AI 智慧拍照</PrimaryButton></div>
        <div className="frame-b h-4" />
      </div>

      {scene && style ? (
        <Link to="/plan" className="mt-5 block rounded-2xl bg-white/70 p-4 active:bg-white">
          <p className="text-sm text-stone">上次的設定</p>
          <p className="mt-1 font-semibold">{scene.name}・{style.name}</p>
          <p className="mt-1 text-sm text-gold-deep">繼續拍攝計畫</p>
        </Link>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Link to="/guide" className="rounded-2xl bg-white/70 p-4 active:bg-white">
          <p className="font-semibold">姿勢庫</p>
          <p className="mt-1 text-sm text-stone">{poses.length} 種姿勢，附說明</p>
        </Link>
        <Link to="/profile" className="rounded-2xl bg-white/70 p-4 active:bg-white">
          <p className="font-semibold">老婆的偏好</p>
          <p className="mt-1 text-sm text-stone">記下她喜歡的風格</p>
        </Link>
      </div>

      <InstallHint />

      {!introSeen ? (
        <div role="dialog" aria-modal="true" aria-label="歡迎使用 WifeShot" className="fixed inset-0 z-40 flex items-end bg-cocoa/40">
          <div className="safe-bottom mx-auto w-full max-w-md rounded-t-3xl bg-cream p-6">
            <h2 className="font-display text-xl font-semibold">歡迎使用 WifeShot</h2>
            <ul className="mt-4 space-y-3 text-sm leading-relaxed text-cocoa-soft">
              <li>不用註冊帳號，打開就能用。</li>
              <li>照片和設定預設只存在這支手機裡，不會自動上傳。</li>
              <li>現在可以拍照並存在手機裡。AI 分析和語音還在開發中。</li>
            </ul>
            <div className="mt-6 space-y-3">
              <PrimaryButton onClick={markIntroSeen}>開始使用</PrimaryButton>
              <SecondaryButton to="/privacy">先看隱私說明</SecondaryButton>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
