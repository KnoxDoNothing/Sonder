import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Page, PageHeader, PrimaryButton } from '@/components/ui';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { getPhotoFile, listPhotos } from '@/services/storage/photoRepo';
import { canShareFiles, downloadFile } from '@/services/share';
import type { PhotoMeta } from '@/types/photo';

const MAX = 10;

function PickThumb({ photo, selected, onToggle }: { photo: PhotoMeta; selected: boolean; onToggle: () => void }) {
  const url = useObjectUrl(photo.thumb, photo.thumbMime);
  return (
    <button type="button" aria-pressed={selected} aria-label="選取照片" onClick={onToggle} className={`relative aspect-[3/4] overflow-hidden rounded-xl bg-cream-deep ${selected ? 'ring-4 ring-gold' : ''}`}>
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      {selected ? <span aria-hidden className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-gold text-xs text-white">✓</span> : null}
    </button>
  );
}

export function SocialSharing() {
  const { id } = useParams();
  const [photos, setPhotos] = useState<PhotoMeta[] | null>(null);
  const [selected, setSelected] = useState<string[]>(id ? [id] : []);
  const [files, setFiles] = useState<Record<string, File>>({});
  const loading = useRef(new Set<string>());
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPhotos().then((p) => !cancelled && setPhotos(p), () => !cancelled && setPhotos([]));
    return () => {
      cancelled = true;
    };
  }, []);

  // Preload selected files so the share call can run synchronously inside the tap
  // (iOS only allows share() shortly after a user gesture).
  useEffect(() => {
    let cancelled = false;
    for (const sid of selected) {
      if (files[sid] || loading.current.has(sid)) continue;
      loading.current.add(sid);
      getPhotoFile(sid).then((f) => {
        loading.current.delete(sid);
        if (f && !cancelled) setFiles((prev) => ({ ...prev, [sid]: f }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [selected, files]);

  const toggle = (pid: string) =>
    setSelected((s) => (s.includes(pid) ? s.filter((x) => x !== pid) : s.length >= MAX ? s : [...s, pid]));

  const ready = selected.length > 0 && selected.every((sid) => files[sid]);
  const list = selected.map((sid) => files[sid]).filter(Boolean);

  const share = () => {
    if (!ready) return;
    if (!canShareFiles(list[0]) || !navigator.canShare({ files: list })) {
      list.forEach(downloadFile);
      setNote('這個瀏覽器不能直接分享，已改為下載照片檔案。');
      return;
    }
    navigator.share({ files: list, title: 'WifeShot' }).then(
      () => setNote(null),
      (e: unknown) => {
        if ((e as { name?: string })?.name !== 'AbortError') {
          list.forEach(downloadFile);
          setNote('分享失敗，已改為下載照片檔案。');
        }
      },
    );
  };

  return (
    <>
      <PageHeader title="分享到社群" />
      <Page>
        {photos === null ? (
          <p className="mt-6 text-center text-sm text-stone">讀取中…</p>
        ) : photos.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-white/70 p-4 text-sm">還沒有照片可以分享。<Link to="/camera" className="text-gold-deep"> 去拍一張</Link></p>
        ) : (
          <>
            <p className="mb-3 text-sm text-stone">選好照片後按分享（最多 {MAX} 張）。在分享選單選「儲存影像」就會存到「照片」App。</p>
            <div className="grid grid-cols-3 gap-2">
              {photos.map((p) => <PickThumb key={p.id} photo={p} selected={selected.includes(p.id)} onToggle={() => toggle(p.id)} />)}
            </div>
            {note ? <p role="status" className="mt-3 text-sm text-gold-deep">{note}</p> : null}
            <div className="mt-5"><PrimaryButton onClick={share} disabled={!ready}>{selected.length ? `分享 ${selected.length} 張` : '先選照片'}</PrimaryButton></div>
          </>
        )}
      </Page>
    </>
  );
}
