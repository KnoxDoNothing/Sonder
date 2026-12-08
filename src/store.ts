export interface Photo { id: string; blob: Blob; at: number; title: string }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('wifeshot', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' })
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(db => new Promise<T>((res, rej) => {
    const r = f(db.transaction('photos', mode).objectStore('photos'))
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  }))
}
export const addPhoto = (p: Photo) => tx('readwrite', s => s.put(p))
export const listPhotos = () => tx<Photo[]>('readonly', s => s.getAll()).then(a => a.sort((x, y) => y.at - x.at))
export const deletePhoto = (id: string) => tx('readwrite', s => s.delete(id))
export const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
