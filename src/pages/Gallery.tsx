import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Page, PageHeader, SecondaryButton } from '@/components/ui';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { listPhotos } from '@/services/storage/photoRepo';
import { allBackups } from '@/services/cloud/backupRepo';
import type { BackupStatus } from '@/types/cloud';
import type { PhotoMeta } from '@/types/photo';

function Thumb({ photo, backup }: { photo: PhotoMeta; backup?: BackupStatus }) {
  const url = useObjectUrl(photo.thumb, photo.thumbMime);
  return (
    <Link to={`/gallery/${photo.id}`} aria-label="開啟照片" data-testid="gallery-item" className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-cream-deep">
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      {backup === 'synced' ? <span data-testid="badge-synced" className="absolute bottom-1 right-1 rounded-full bg-cream/90 px-1.5 py-0.5 text-[10px] text-cocoa">已備份</span> : null}
      {backup === 'failed' ? <span data-testid="badge-failed" className="absolute bottom-1 right-1 rounded-full bg-blush px-1.5 py-0.5 text-[10px] text-cocoa">備份失敗</span> : null}
    </Link>
  );
}

export function PhotoGallery() {
  const [photos, setPhotos] = useState<PhotoMeta[] | null>(null);
  const [backups, setBackups] = useState<Map<string, BackupStatus>>(new Map());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listPhotos().then(
      (p) => !cancelled && setPhotos(p),
      () => !cancelled && setFailed(true),
    );
    allBackups().then((b) => !cancelled && setBackups(new Map(b.map((x) => [x.photoId, x.status]))), () => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <PageHeader title="我的美照" back={false} right={photos?.length ? <Link to="/share" className="text-sm text-gold-deep">分享</Link> : undefined} />
      <Page>
        {failed ? (
          <p role="alert" className="mt-4 rounded-2xl bg-blush-soft p-4 text-sm">讀不到儲存的照片。如果你在無痕模式，瀏覽器可能不允許儲存。</p>
        ) : photos === null ? (
          <p className="mt-6 text-center text-sm text-stone">讀取中…</p>
        ) : photos.length === 0 ? (
          <>
            <div className="frame mt-4 rounded-3xl bg-white/60 p-6 text-center">
              <p className="font-display text-lg font-semibold">還沒有照片</p>
              <p className="mt-2 text-sm leading-relaxed text-stone">拍下的照片會存在這支手機裡，不會自動上傳。</p>
              <div className="frame-b h-2" />
            </div>
            <div className="mt-5 space-y-3"><SecondaryButton to="/camera">去拍第一張</SecondaryButton></div>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-stone">{photos.length} 張，都在這支手機裡</p>
            <div className="grid grid-cols-3 gap-2">{photos.map((p) => <Thumb key={p.id} photo={p} backup={backups.get(p.id)} />)}</div>
          </>
        )}
      </Page>
    </>
  );
}
