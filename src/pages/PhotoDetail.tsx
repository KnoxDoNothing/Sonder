import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton, SecondaryButton } from '@/components/ui';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { deletePhoto, getPhotoFile, getPhotoMeta } from '@/services/storage/photoRepo';
import { sharePhoto } from '@/services/share';
import { Dialog } from '@/components/Dialog';
import { cloud } from '@/services/cloud';
import { getBackup } from '@/services/cloud/backupRepo';
import { useSettingsStore } from '@/stores/settingsStore';
import { CloudError, cloudErrorText, type BackupRecord } from '@/types/cloud';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { poseById } from '@/data/poses';
import { formatBytes } from '@/utils/platform';
import type { PhotoMeta } from '@/types/photo';

export function PhotoDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<PhotoMeta | null | undefined>(undefined);
  const [file, setFile] = useState<File | null>(null);
  const [fileBuf, setFileBuf] = useState<ArrayBuffer | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [backup, setBackup] = useState<BackupRecord | undefined>(undefined);
  const [askDelete, setAskDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<string | null>(null);
  const consent = useSettingsStore((st) => st.consentCloudBackup);
  const reloadBackup = useCallback(() => getBackup(id).then(setBackup, () => setBackup(undefined)), [id]);
  useEffect(() => {
    void reloadBackup();
  }, [reloadBackup]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [m, f] = await Promise.all([getPhotoMeta(id), getPhotoFile(id)]);
      if (cancelled) return;
      setMeta(m ?? null);
      setFile(f);
      setFileBuf(f ? await f.arrayBuffer() : null);
    })().catch(() => !cancelled && setMeta(null));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const url = useObjectUrl(fileBuf, meta?.mime ?? 'image/jpeg');

  if (meta === undefined) return (<><PageHeader title="照片" /><Page><p className="mt-6 text-center text-sm text-stone">讀取中…</p></Page></>);
  if (meta === null) return (<><PageHeader title="照片" /><Page><p className="mt-6 rounded-2xl bg-white/70 p-4 text-sm">找不到這張照片，可能已經刪除。</p><div className="mt-4"><SecondaryButton to="/gallery">回相簿</SecondaryButton></div></Page></>);

  const share = async () => {
    if (!file) return;
    const r = await sharePhoto(file);
    setNote(r === 'downloaded' ? '已下載照片檔案' : null);
  };
  const errMsg = (e: unknown) => cloudErrorText[e instanceof CloudError ? e.kind : 'server'];
  const doBackup = async () => {
    setBusy(true);
    setCloudMsg(null);
    try {
      await cloud.backupPhoto(meta.id);
      setCloudMsg('已備份到雲端。');
    } catch (e) {
      setCloudMsg(errMsg(e));
    } finally {
      setBusy(false);
      void reloadBackup();
    }
  };
  const removeCloudCopy = async () => {
    setBusy(true);
    setCloudMsg(null);
    try {
      await cloud.deleteCloudCopy(meta.id);
      setCloudMsg('已刪除雲端備份，手機裡的照片還在。');
    } catch (e) {
      setCloudMsg(`${errMsg(e)} 雲端備份尚未刪除。`);
    } finally {
      setBusy(false);
      void reloadBackup();
    }
  };
  const deleteLocal = async () => {
    await deletePhoto(meta.id);
    navigate('/gallery', { replace: true });
  };
  const remove = () => {
    if (backup) setAskDelete(true);
    else if (window.confirm('刪除這張照片？這個動作無法復原。')) void deleteLocal();
  };
  const removeBoth = async () => {
    setBusy(true);
    try {
      await cloud.deleteCloudCopy(meta.id); // cloud first: if it fails, keep the local photo so the user can retry
      await deleteLocal();
    } catch (e) {
      setAskDelete(false);
      setCloudMsg(`${errMsg(e)} 照片沒有被刪除。`);
      setBusy(false);
    }
  };

  const scene = meta.sceneId ? sceneById.get(meta.sceneId)?.name : undefined;
  const style = meta.styleId ? styleById.get(meta.styleId)?.name : undefined;
  const pose = meta.poseId ? poseById.get(meta.poseId)?.name : undefined;

  return (
    <>
      <PageHeader title={new Date(meta.createdAt).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} />
      <Page>
        {url ? <img src={url} alt="照片" data-testid="detail-image" className="w-full rounded-2xl bg-cream-deep" /> : <div className="aspect-[3/4] rounded-2xl bg-cream-deep" />}
        <dl className="mt-4 divide-y divide-cocoa/10 text-sm">
          {scene || style ? <div className="flex gap-3 py-2"><dt className="w-16 text-stone">場景</dt><dd>{[scene, style].filter(Boolean).join('・')}</dd></div> : null}
          {pose ? <div className="flex gap-3 py-2"><dt className="w-16 text-stone">姿勢</dt><dd>{pose}</dd></div> : null}
          <div className="flex gap-3 py-2"><dt className="w-16 text-stone">雲端</dt><dd data-testid="backup-state">{backup?.status === 'synced' ? '已備份' : backup?.status === 'failed' ? `備份失敗（${cloudErrorText[backup.error ?? 'server']}）` : '只在這支手機'}</dd></div>
          <div className="flex gap-3 py-2"><dt className="w-16 text-stone">大小</dt><dd>{meta.width}×{meta.height}・{formatBytes(meta.byteSize)}</dd></div>
        </dl>
        {note ? <p className="mt-2 text-sm text-gold-deep">{note}</p> : null}
        <div className="mt-5 space-y-3">
          <PrimaryButton onClick={share} disabled={!file}>分享 / 存到照片 App</PrimaryButton>
          {consent && backup?.status !== 'synced' ? <SecondaryButton onClick={doBackup}>{busy ? '備份中…' : backup?.status === 'failed' ? '重試雲端備份' : '備份到雲端'}</SecondaryButton> : null}
          {backup ? <SecondaryButton onClick={removeCloudCopy}>刪除雲端備份</SecondaryButton> : null}
          <SecondaryButton onClick={remove}>刪除照片</SecondaryButton>
        </div>
        {cloudMsg ? <p role="status" className="mt-3 rounded-xl bg-white/70 p-3 text-sm">{cloudMsg}</p> : null}
        {askDelete ? (
          <Dialog
            title="這張照片也在雲端"
            busy={busy}
            onClose={() => setAskDelete(false)}
            actions={[
              { label: '手機和雲端都刪除', kind: 'danger', onClick: removeBoth },
              { label: '只刪手機上的', kind: 'plain', onClick: () => void deleteLocal() },
              { label: '取消', kind: 'plain', onClick: () => setAskDelete(false) },
            ]}
          >
            <p>「只刪手機上的」會讓雲端備份留著，之後只能用「刪除所有雲端資料」清掉。</p>
          </Dialog>
        ) : null}
        <p className="mt-4 text-xs leading-relaxed text-stone">存到「照片」App：按分享，再選「儲存影像」。</p>
      </Page>
    </>
  );
}
