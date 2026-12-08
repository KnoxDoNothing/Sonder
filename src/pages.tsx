import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { POSES, SCENES, STYLES, generatePlan } from './data'
import { PoseFigure } from './PoseFigure'
import { deletePhoto, listPhotos } from './store'
import type { Photo } from './store'
import { saveToDevice } from './share'

function Shell({ title, back, children }: { title: string; back?: string; children: ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-28 pt-4">
      <header className="mb-5 flex items-center gap-3">
        {back && <Link to={back} className="grid h-10 w-10 place-items-center rounded-full bg-white text-lg shadow-sm" aria-label="返回">←</Link>}
        <h1 className="text-xl font-semibold">{title}</h1>
      </header>
      {children}
    </div>
  )
}
const Big = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="block rounded-2xl bg-brown py-4 text-center text-lg font-medium text-cream shadow-md active:scale-[0.98]">{children}</Link>
)

export function Home() {
  const day = Math.floor(Date.now() / 864e5)
  const pose = POSES[day % POSES.length], scene = SCENES[day % SCENES.length]
  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-10">
      <h1 className="text-center text-4xl font-semibold tracking-wide text-brown">Wife<span className="text-gold">Shot</span></h1>
      <p className="mt-2 text-center text-warm">讓每個老公，都有一位專屬攝影教練</p>
      <div className="mt-8"><Big to="/scenes">開始智慧拍照</Big></div>

      <section className="mt-8">
        <h2 className="mb-3 font-medium">場景推薦</h2>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {SCENES.slice(0, 6).map(s => (
            <Link key={s.id} to={`/styles?scene=${s.id}`} className="grid h-24 w-24 shrink-0 place-items-center rounded-2xl bg-white shadow-sm">
              <span className="text-3xl">{s.emoji}</span><span className="text-sm">{s.name}</span>
            </Link>))}
        </div>
      </section>

      <section className="mt-6 rounded-3xl bg-blush/40 p-5">
        <h2 className="mb-3 font-medium">今日拍攝任務</h2>
        <div className="flex items-center gap-4">
          <PoseFigure p={pose} size={64} />
          <div>
            <p>在{scene.name}拍一張「{pose.name}」</p>
            <Link to={`/styles?scene=${scene.id}`} className="mt-2 inline-block text-sm text-gold underline">去拍這張 →</Link>
          </div>
        </div>
      </section>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Link to="/gallery" className="rounded-2xl bg-white p-5 text-center shadow-sm">🖼️<br />我的美照</Link>
        <Link to="/scenes" className="rounded-2xl bg-white p-5 text-center shadow-sm">🎨<br />選風格</Link>
      </div>
    </div>
  )
}

export function Scenes() {
  return (
    <Shell title="今天在哪裡拍？" back="/">
      <div className="grid grid-cols-2 gap-4">
        {SCENES.map(s => (
          <Link key={s.id} to={`/styles?scene=${s.id}`} className="grid aspect-square place-items-center rounded-3xl bg-white shadow-sm active:scale-95">
            <div className="text-center"><div className="text-5xl">{s.emoji}</div><div className="mt-2 font-medium">{s.name}</div></div>
          </Link>))}
      </div>
    </Shell>
  )
}

export function Styles() {
  const [q] = useSearchParams()
  const scene = q.get('scene') ?? 'cafe'
  return (
    <Shell title="想拍出什麼感覺？" back="/scenes">
      <div className="space-y-3">
        {STYLES.map(s => (
          <Link key={s.id} to={`/plan?scene=${scene}&style=${s.id}`} className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm active:scale-[0.98]">
            <span className="text-3xl">{s.emoji}</span>
            <div><div className="font-medium">{s.name}</div><div className="text-sm text-warm">{s.mood}</div></div>
          </Link>))}
      </div>
    </Shell>
  )
}

export function Plan() {
  const [q] = useSearchParams()
  const scene = SCENES.find(s => s.id === q.get('scene')), style = STYLES.find(s => s.id === q.get('style'))
  const tasks = useMemo(() => (scene && style ? generatePlan(scene.id, style.id) : []), [scene, style])
  if (!scene || !style) return <Shell title="拍攝計畫" back="/scenes"><Big to="/scenes">先選場景和風格</Big></Shell>
  return (
    <Shell title={`${scene.emoji} ${scene.name} · ${style.name}`} back={`/styles?scene=${scene.id}`}>
      <p className="mb-1 text-xs text-warm">此計畫由內建規則產生（尚未連接 AI，Phase 2 才會有）。</p>
      <p className="mb-4 text-sm">背景提醒：{scene.bg}。</p>
      <div className="space-y-3">
        {tasks.map(t => (
          <details key={t.id} className="rounded-2xl bg-white p-4 shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-4">
              <PoseFigure p={t.pose} size={52} />
              <div><div className="font-medium">{t.title}</div><div className="text-sm text-warm">{t.pose.cat} · {t.pose.shot} · {'★'.repeat(t.pose.level)}</div></div>
            </summary>
            <dl className="mt-3 space-y-1 text-sm">
              <div><b>身體：</b>{t.pose.body}</div><div><b>頭部：</b>{t.pose.head}</div>
              <div><b>手：</b>{t.pose.hands}</div><div><b>腳：</b>{t.pose.feet}</div>
              <div><b>眼神：</b>{t.pose.eyes}</div><div><b>老公位置：</b>{t.pose.photographer}</div>
              <div><b>手機：</b>{t.pose.phone}；{t.pose.distance}</div>
            </dl>
          </details>))}
      </div>
      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-cream via-cream to-transparent px-5 pb-6 pt-8">
        <div className="mx-auto max-w-md"><Big to={`/shoot?scene=${scene.id}&style=${style.id}`}>開始拍攝</Big></div>
      </div>
    </Shell>
  )
}

function Thumb({ p, onDelete }: { p: Photo; onDelete: () => void }) {
  const url = useMemo(() => URL.createObjectURL(p.blob), [p.blob])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
      <img src={url} alt={p.title} className="aspect-[3/4] w-full object-cover" />
      <div className="flex gap-2 p-2 text-sm">
        <button className="flex-1 rounded-xl bg-blush/50 py-2" onClick={() => saveToDevice(p.blob, `wifeshot-${p.at}.jpg`).catch(() => {})}>存到相簿</button>
        <button className="rounded-xl bg-cream px-3 py-2 text-warm" onClick={() => confirm('確定刪除這張照片？') && onDelete()}>刪除</button>
      </div>
    </div>
  )
}

export function Gallery() {
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const load = () => listPhotos().then(setPhotos).catch(() => setPhotos([]))
  useEffect(() => { load() }, [])
  return (
    <Shell title="我的美照" back="/">
      <p className="mb-4 text-xs text-warm">照片只存在這支手機的瀏覽器儲存空間，不會上傳。清除 Safari 網站資料會一併刪除，重要照片請按「存到相簿」。</p>
      {photos === null ? <p className="text-warm">載入中…</p> : photos.length === 0 ? <p className="text-warm">還沒有照片，去拍第一張吧。</p> : (
        <div className="grid grid-cols-2 gap-3">
          {photos.map(p => <Thumb key={p.id} p={p} onDelete={() => deletePhoto(p.id).then(load)} />)}
        </div>)}
    </Shell>
  )
}
