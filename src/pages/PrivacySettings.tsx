import { useCallback, useEffect, useRef, useState } from 'react';
import { Page, PageHeader, SecondaryButton } from '@/components/ui';
import { Dialog } from '@/components/Dialog';
import { AccountSection } from '@/components/AccountSection';
import { useSettingsStore } from '@/stores/settingsStore';
import { cloud, currentProfileBackup } from '@/services/cloud';
import { CloudError, cloudErrorText, type CloudErrorKind } from '@/types/cloud';
import type { BackupSummary } from '@/services/cloud/service';
import { formatBytes } from '@/utils/platform';

const errText = (e: unknown) => cloudErrorText[(e instanceof CloudError ? e.kind : 'server') as CloudErrorKind];

function Switch({ label, desc, checked, onChange, disabled }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-4 rounded-2xl bg-white/70 p-4 ${disabled ? 'opacity-60' : ''}`}>
      <span className="flex-1"><span className="block font-semibold">{label}</span><span className="mt-1 block text-sm leading-relaxed text-stone">{desc}</span></span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-6 w-11 shrink-0 accent-[#9c7b43]" />
    </label>
  );
}

type Dlg = 'consent' | 'wipe' | null;

export function PrivacySettings() {
  const s = useSettingsStore();
  const [summary, setSummary] = useState<BackupSummary | null>(null);
  const [usage, setUsage] = useState<{ photoCount: number; totalBytes: number } | null>(null);
  const [dialog, setDialog] = useState<Dlg>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSummary(await cloud.summary());
    } catch {
      setSummary(null);
    }
    if (useSettingsStore.getState().consentCloudBackup && cloud.configured) {
      cloud.usage().then(setUsage, () => setUsage(null));
    } else {
      setUsage(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads async external state on mount
    void refresh();
    return () => abort.current?.abort();
  }, [refresh, s.consentCloudBackup]);

  const agree = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await cloud.enable(); // creates the anonymous identity; consent is recorded only if this works
      s.setConsentCloudBackup(true);
      setDialog(null);
      setMsg({ kind: 'ok', text: '已開啟雲端備份。照片不會自動上傳，請按「立即備份」，或打開「新照片自動備份」。' });
    } catch (e) {
      setDialog(null);
      setMsg({ kind: 'error', text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const backupNow = async () => {
    setBusy(true);
    setMsg(null);
    setProgress([0, summary ? summary.total - summary.synced : 0]);
    abort.current = new AbortController();
    try {
      const r = await cloud.backupAll({ signal: abort.current.signal, profile: currentProfileBackup(), onProgress: (d, t) => setProgress([d, t]) });
      if (r.stoppedBy) setMsg({ kind: 'error', text: `已備份 ${r.done} 張後中斷。${cloudErrorText[r.stoppedBy]}` });
      else if (r.failed) setMsg({ kind: 'error', text: `完成 ${r.done} 張，${r.failed} 張失敗，可以再按一次重試。` });
      else setMsg({ kind: 'ok', text: r.total === 0 ? '沒有需要備份的照片。偏好設定已更新。' : `已備份 ${r.done} 張照片與偏好設定。` });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(e) });
    } finally {
      setBusy(false);
      setProgress(null);
      void refresh();
    }
  };

  const wipe = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await cloud.deleteAllCloudData();
      s.setConsentCloudBackup(false);
      setDialog(null);
      setMsg({ kind: 'ok', text: '已刪除所有雲端資料和匿名身分。手機裡的照片沒有被動到。' });
    } catch (e) {
      setDialog(null);
      setMsg({ kind: 'error', text: `${errText(e)} 雲端資料尚未刪除。` });
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const hasCloudData = !!summary && summary.synced + summary.identityLost > 0;
  const pending = summary ? summary.pending + summary.failed : 0;

  return (
    <>
      <PageHeader title="隱私設定" />
      <Page>
        <div className="rounded-2xl bg-white/70 p-4 text-sm leading-relaxed text-cocoa-soft">
          <p className="font-semibold text-cocoa">預設：全部留在這支手機</p>
          <p className="mt-1">照片存在手機的瀏覽器儲存空間，設定與偏好也一樣。沒有同意下面的選項之前，不會連線到任何雲端服務。</p>
        </div>

        <AccountSection />

        <p className="mb-2 mt-6 text-sm text-stone">三個同意是分開的，預設都關閉。</p>

        <Switch label="允許把照片送去 AI 分析" desc="只在你按下「AI 深度檢查」或「AI 比較」，並在確認畫面看過要送出的兩張圖之後，才會送出那一次。不會持續上傳影片。圖片經伺服器轉送給 AI 供應商分析（確認畫面會寫明是哪一家與它的資料政策），我們不儲存。" checked={s.consentAiUpload} onChange={s.setConsentAiUpload} />

        <div className="mt-3">
          <Switch label="允許取得目標照片（AI 生成）" desc="任務的目標照片由雲端 AI（伺服器設定的供應商，預設是免費的 Cloudflare）依場景、風格、姿勢生成。只送出這些代號，不含任何照片。會建立匿名身分並連線到伺服器。" checked={s.consentTargetGeneration} onChange={s.setConsentTargetGeneration} />
        </div>

        <div className="mt-3">
          <Switch
            label="雲端備份"
            desc={cloud.configured ? '把你選擇備份的照片和偏好存到私人雲端空間，使用匿名身分，不需要 Email。' : '這個版本還沒有連接雲端服務，所以無法開啟。'}
            checked={s.consentCloudBackup}
            disabled={!cloud.configured || busy}
            onChange={(v) => (v ? setDialog('consent') : (s.setConsentCloudBackup(false), setMsg({ kind: 'ok', text: '已停止備份。已上傳的資料還在雲端，可以在下面刪除。' })))}
          />
        </div>

        {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl p-3 text-sm ${msg.kind === 'error' ? 'bg-blush-soft' : 'bg-white/70 text-gold-deep'}`}>{msg.text}</p> : null}

        {cloud.configured && (s.consentCloudBackup || hasCloudData) ? (
          <section className="mt-5 rounded-2xl bg-white/70 p-4" aria-label="雲端備份狀態">
            <p className="font-semibold">備份狀態</p>
            <dl className="mt-2 divide-y divide-cocoa/10 text-sm" data-testid="backup-status">
              <div className="flex justify-between py-2"><dt>手機裡的照片</dt><dd>{summary ? `${summary.total} 張` : '…'}</dd></div>
              <div className="flex justify-between py-2"><dt>已備份</dt><dd>{summary ? `${summary.synced} 張` : '…'}</dd></div>
              <div className="flex justify-between py-2"><dt>尚未備份</dt><dd>{summary ? `${summary.pending} 張` : '…'}</dd></div>
              {summary && summary.failed > 0 ? <div className="flex justify-between py-2"><dt>備份失敗</dt><dd>{summary.failed} 張</dd></div> : null}
              {usage ? <div className="flex justify-between py-2"><dt>雲端使用量</dt><dd>{usage.photoCount} 張・{formatBytes(usage.totalBytes)}</dd></div> : null}
            </dl>
            {summary && summary.identityLost > 0 ? (
              <p role="alert" className="mt-2 text-sm text-cocoa">有 {summary.identityLost} 張照片的雲端備份屬於已失效的匿名身分，從這支手機無法再管理它們。</p>
            ) : null}

            {s.consentCloudBackup ? (
              <div className="mt-3 space-y-3">
                <button type="button" onClick={backupNow} disabled={busy} className="block w-full rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream disabled:opacity-50">
                  {progress ? `備份中 ${progress[0]}/${progress[1]}` : pending > 0 ? `立即備份（${pending} 張）` : '立即備份（更新偏好設定）'}
                </button>
                {progress ? <button type="button" onClick={() => abort.current?.abort()} className="block w-full text-center text-sm text-gold-deep">停止</button> : null}
                <Switch label="新照片自動備份" desc="每次儲存新照片後自動上傳。需要網路，失敗的會留在「尚未備份」。" checked={s.autoBackup} onChange={s.setAutoBackup} />
              </div>
            ) : null}

            {hasCloudData || s.consentCloudBackup ? (
              <div className="mt-3"><SecondaryButton onClick={() => setDialog('wipe')}>刪除所有雲端資料</SecondaryButton></div>
            ) : null}
          </section>
        ) : null}

        <p className="mt-6 text-xs leading-relaxed text-stone">匿名身分只存在這個瀏覽器裡，無法用 Email 找回。換手機、清除 Safari 網站資料或移除主畫面 App，就無法再管理舊的雲端備份。</p>
      </Page>

      {dialog === 'consent' ? (
        <Dialog
          title="開啟雲端備份？"
          busy={busy}
          onClose={() => setDialog(null)}
          actions={[
            { label: busy ? '正在建立匿名身分…' : '同意並開啟', kind: 'primary', onClick: agree },
            { label: '不要', kind: 'plain', onClick: () => setDialog(null) },
          ]}
        >
          <ul className="list-disc space-y-2 pl-5">
            <li>會建立一個匿名身分，不需要 Email。</li>
            <li>你備份的照片，以及「我的偏好」裡的內容（包含備註），會上傳到只有這個身分能讀取的私人空間。</li>
            <li><strong>這個匿名身分無法找回。</strong>換手機、清除 Safari 資料或移除主畫面 App 後，就無法再管理這些雲端備份。</li>
            <li>隨時可以在這裡停止備份，或刪除所有雲端資料。</li>
            <li>這個同意只管備份。AI 分析、取得目標照片是另外的同意，各自獨立。</li>
          </ul>
        </Dialog>
      ) : null}

      {dialog === 'wipe' ? (
        <Dialog
          title="刪除所有雲端資料？"
          busy={busy}
          onClose={() => setDialog(null)}
          actions={[
            { label: busy ? '刪除中…' : '永久刪除雲端資料', kind: 'danger', onClick: wipe },
            { label: '取消', kind: 'plain', onClick: () => setDialog(null) },
          ]}
        >
          <p>會刪除雲端上所有備份的照片、偏好設定，以及這個匿名身分。<strong>無法復原。</strong>手機裡的照片不受影響。</p>
        </Dialog>
      ) : null}
    </>
  );
}
