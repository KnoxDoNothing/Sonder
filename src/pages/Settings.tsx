import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Page, PageHeader, SecondaryButton } from '@/components/ui';
import { useSetupStore } from '@/stores/setupStore';
import { useProfileStore } from '@/stores/profileStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { countPhotos, deleteAllPhotos, getStorageStatus, requestPersistence, type StorageStatus } from '@/services/storage/photoRepo';
import { formatBytes } from '@/utils/platform';

const status: [string, string, boolean][] = [
  ['場景、風格、姿勢教學', '可用', true],
  ['內建拍攝計畫與逐步指導', '可用', true],
  ['相機、拍照、本機儲存、分享', '可用（尚未在實機驗證）', true],
  ['雲端備份與匿名身份', '已實作，尚未在真實雲端專案驗證', true],
  ['環境、姿勢、構圖、照片 AI 分析', '第 4 階段', false],
  ['語音導拍', '第 5 階段', false],
];

export function Settings() {
  const [storage, setStorage] = useState<(StorageStatus & { count: number }) | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const refresh = () => Promise.all([getStorageStatus(), countPhotos()]).then(([s, count]) => setStorage({ ...s, count }), () => setStorage(null));
  useEffect(() => {
    let cancelled = false;
    Promise.all([getStorageStatus(), countPhotos()]).then(([s, count]) => !cancelled && setStorage({ ...s, count }), () => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const persist = async () => {
    const r = await requestPersistence();
    setMsg(r === null ? '這個瀏覽器不支援' : r ? '已要求保留，瀏覽器不會自動清除照片' : '瀏覽器沒有答應，空間不足時照片可能被清除');
    void refresh();
  };
  const clearPhotos = async () => {
    if (!window.confirm('刪除這支手機裡所有照片？這個動作無法復原。')) return;
    await deleteAllPhotos();
    setMsg('已刪除所有照片');
    void refresh();
  };
  const reset = () => {
    if (!window.confirm('清除目前的拍攝設定？偏好資料不會被清除。')) return;
    useSetupStore.getState().resetSession();
  };
  const resetAll = () => {
    if (!window.confirm('清除這支手機上所有設定、偏好和照片？這個動作無法復原。雲端備份不會被刪除，請先到隱私設定刪除。')) return;
    useSetupStore.getState().resetSession();
    useProfileStore.getState().reset();
    useSettingsStore.setState({ introSeen: false, cameraPrimed: false, installHintDismissed: false, consentAiUpload: false, consentCloudBackup: false });
    void deleteAllPhotos().then(refresh);
  };
  return (
    <>
      <PageHeader title="設定" />
      <Page>
        <p className="text-sm font-semibold">功能狀態</p>
        <ul className="mt-2 divide-y divide-cocoa/10 rounded-2xl bg-white/70 text-sm">
          {status.map(([name, s, ok]) => (
            <li key={name} className="flex items-center justify-between gap-3 px-4 py-3"><span>{name}</span><span className={ok ? 'text-gold-deep' : 'text-stone'}>{s}</span></li>
          ))}
        </ul>
        <p className="mt-6 text-sm font-semibold">本機儲存</p>
        <dl className="mt-2 divide-y divide-cocoa/10 rounded-2xl bg-white/70 text-sm" data-testid="storage-status">
          <div className="flex justify-between px-4 py-3"><dt>照片數量</dt><dd>{storage ? `${storage.count} 張` : '…'}</dd></div>
          <div className="flex justify-between px-4 py-3"><dt>已使用 / 可用</dt><dd>{storage ? `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}` : '…'}</dd></div>
          <div className="flex justify-between px-4 py-3"><dt>保留保護</dt><dd>{storage ? (storage.persisted === null ? '不支援' : storage.persisted ? '已啟用' : '未啟用') : '…'}</dd></div>
        </dl>
        {msg ? <p role="status" className="mt-2 text-sm text-gold-deep">{msg}</p> : null}
        <div className="mt-3 space-y-3">
          <SecondaryButton onClick={persist}>要求瀏覽器保留我的照片</SecondaryButton>
          <SecondaryButton onClick={clearPhotos}>刪除所有照片</SecondaryButton>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-stone">iPhone 的 Safari 在空間不足或長期沒使用時，可能清除網站資料。重要的照片請用分享存到「照片」App。</p>

        <div className="mt-6 space-y-3">
          <SecondaryButton to="/privacy">隱私設定</SecondaryButton>
          <SecondaryButton onClick={reset}>重新開始拍攝設定</SecondaryButton>
          <SecondaryButton onClick={resetAll}>清除所有本機資料</SecondaryButton>
        </div>
        <p className="mt-6 text-center text-xs text-stone">WifeShot 0.3.0（Phase 3）</p>
        <p className="mt-2 text-center text-xs"><Link to="/" className="text-gold-deep">回首頁</Link></p>
      </Page>
    </>
  );
}
