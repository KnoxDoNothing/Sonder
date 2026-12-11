import { useEffect, useState } from 'react';

/** Object URL for an in-memory image, revoked when the data changes or the component unmounts. */
export function useObjectUrl(data: ArrayBuffer | null | undefined, mime: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!data) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing with an external resource (object URL lifecycle)
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(new Blob([data], { type: mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [data, mime]);
  return url;
}
