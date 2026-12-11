import { useSettingsStore } from '@/stores/settingsStore';
import { shouldShowIosInstallHint } from '@/utils/platform';

/** iOS has no install prompt API, so explain "Add to Home Screen". Only shown in iOS Safari, not once installed. */
export function InstallHint() {
  const { installHintDismissed, dismissInstallHint } = useSettingsStore();
  if (installHintDismissed || !shouldShowIosInstallHint()) return null;
  return (
    <div className="mt-5 rounded-2xl bg-blush-soft p-4 text-sm leading-relaxed">
      <p className="font-semibold">加到主畫面，用起來更像 App</p>
      <p className="mt-1 text-cocoa-soft">在 Safari 按下方的分享按鈕，選「加入主畫面」。</p>
      <button type="button" onClick={dismissInstallHint} className="mt-2 text-gold-deep">知道了</button>
    </div>
  );
}
