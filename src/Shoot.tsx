import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SCENES, STYLES, generatePlan } from './data'
import { useCamera } from './camera'
import { say, stopSay, unlockVoice, voiceOk } from './voice'
import { addPhoto, newId } from './store'
import { saveToDevice } from './share'
import { PoseFigure } from './PoseFigure'

const WHO = { husband: '老公', wife: '老婆', both: '兩個人' } as const
const NUM = ['', '一', '二', '三']

export default function Shoot() {
  const [q] = useSearchParams()
  const nav = useNavigate()
  const scene = SCENES.find(s => s.id === q.get('scene')), style = STYLES.find(s => s.id === q.get('style'))
  const tasks = useMemo(() => (scene && style ? generatePlan(scene.id, style.id) : []), [scene, style])
  const cam = useCamera()
  const [i, setI] = useState(0), [s, setS] = useState(0)
  const [voice, setVoice] = useState({ on: true, rate: 1 })
  const [paused, setPaused] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null)
  const [note, setNote] = useState('')
  const timer = useRef<number>()
  useEffect(() => () => { clearInterval(timer.current); stopSay() }, [])

  if (!tasks.length) return <div className="p-6"><Link to="/scenes" className="underline">請先選場景和風格</Link></div>
  const task = tasks[i], step = task.steps[s], last = s === task.steps.length - 1
  const speak = (t: string) => { if (voice.on) say(t, voice.rate) }
  const go = (ni: number, ns: number) => { setI(ni); setS(ns); setPaused(false); speak(tasks[ni].steps[ns].text) }

  const begin = async () => { unlockVoice(); await cam.start('environment'); speak(step.text) }
  const pause = () => {
    if (paused) { setPaused(false); speak(step.text); return }
    clearInterval(timer.current); setCount(null); stopSay(); setPaused(true)
  }
  const capture = async () => {
    const blob = await cam.capture()
    if (blob) setShot({ blob, url: URL.createObjectURL(blob) }); else setNote('相機還沒準備好，請稍等一下再按。')
  }
  const countdown = () => {
    if (count !== null) return
    let n = 3; setCount(3); speak(NUM[3])
    timer.current = window.setInterval(() => {
      n--
      if (n > 0) { setCount(n); speak(NUM[n]) } else { clearInterval(timer.current); setCount(null); speak('拍照！'); capture() }
    }, 1000)
  }
  const closeShot = () => { if (shot) URL.revokeObjectURL(shot.url); setShot(null) }
  const keep = async () => {
    if (!shot) return
    try {
      await addPhoto({ id: newId(), blob: shot.blob, at: Date.now(), title: task.title })
      navigator.storage?.persist?.()
    } catch { setNote('儲存失敗（瀏覽器儲存空間可能已滿或被禁用）。'); return }
    closeShot()
    if (i < tasks.length - 1) go(i + 1, 0); else nav('/gallery')
  }

  return (
    <div className="mx-auto max-w-md pb-10">
      <div className="relative mx-4 mt-2 aspect-[3/4] max-h-[60dvh] w-[calc(100%-2rem)] overflow-hidden rounded-3xl bg-black">
        <video ref={cam.videoRef} playsInline muted autoPlay
          className="h-full w-full object-cover" style={{ transform: cam.facing === 'user' ? 'scaleX(-1)' : undefined }} />
        {cam.state === 'on' && (
          <div className="pointer-events-none absolute inset-0">
            {[33.3, 66.6].map(p => <div key={'v' + p} className="absolute inset-y-0 w-px bg-white/40" style={{ left: p + '%' }} />)}
            {[33.3, 66.6].map(p => <div key={'h' + p} className="absolute inset-x-0 h-px bg-white/40" style={{ top: p + '%' }} />)}
          </div>)}
        {cam.state !== 'on' && (
          <div className="absolute inset-0 grid place-items-center bg-brown/90 p-6 text-center text-cream">
            <div>
              {cam.state === 'error' && <p className="mb-4 text-sm">{cam.error}</p>}
              {cam.state === 'starting' ? <p>正在開啟相機…</p> :
                <button onClick={begin} className="rounded-2xl bg-gold px-6 py-3 font-medium text-brown">{cam.state === 'error' ? '重試' : '開啟相機並開始'}</button>}
              <p className="mt-4 text-xs opacity-70">按下按鈕後，iPhone 才會詢問相機權限</p>
            </div>
          </div>)}
        {cam.state === 'on' && <button onClick={cam.flip} className="absolute right-3 top-3 rounded-full bg-black/40 px-3 py-2 text-white" aria-label="切換鏡頭">🔄</button>}
        {count !== null && <div className="absolute inset-0 grid place-items-center text-9xl font-bold text-white drop-shadow-lg">{count}</div>}
      </div>

      <div className="mx-4 mt-4 rounded-3xl bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between text-xs text-warm">
          <span>任務 {i + 1} / {tasks.length}・{task.pose.name}</span><span>步驟 {s + 1} / {task.steps.length}</span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-cream"><div className="h-full rounded-full bg-gold" style={{ width: `${((i + (s + 1) / task.steps.length) / tasks.length) * 100}%` }} /></div>
        <div className="mt-3 flex items-center gap-3">
          <PoseFigure p={task.pose} size={48} />
          <div>
            <span className={`rounded-full px-2 py-0.5 text-xs ${step.who === 'husband' ? 'bg-brown text-cream' : 'bg-blush text-brown'}`}>{WHO[step.who]}</span>
            <p className="mt-1 text-lg font-medium leading-snug">{step.text}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 text-sm">
          <button className="rounded-xl bg-cream py-2 disabled:opacity-40" disabled={s === 0} onClick={() => go(i, s - 1)}>上一步</button>
          <button className="rounded-xl bg-cream py-2" onClick={() => speak(step.text)}>重播</button>
          <button className="rounded-xl bg-cream py-2" onClick={pause}>{paused ? '繼續' : '暫停'}</button>
          {last
            ? <button className="rounded-xl bg-brown py-2 text-cream" onClick={countdown}>倒數拍</button>
            : <button className="rounded-xl bg-brown py-2 text-cream" onClick={() => go(i, s + 1)}>完成</button>}
        </div>
        <div className="mt-3 flex items-center justify-between text-sm text-warm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!voice.on} onChange={e => { setVoice({ ...voice, on: !e.target.checked }); if (e.target.checked) stopSay() }} />靜音</label>
          <label className="flex items-center gap-2">語速
            <select value={voice.rate} onChange={e => setVoice({ ...voice, rate: Number(e.target.value) })} className="rounded-lg bg-cream px-2 py-1">
              <option value={0.8}>慢</option><option value={1}>正常</option><option value={1.25}>快</option>
            </select></label>
          <button onClick={() => { go(Math.min(i + 1, tasks.length - 1), 0) }} disabled={i === tasks.length - 1} className="disabled:opacity-40">跳過任務</button>
        </div>
        {!voiceOk && <p className="mt-2 text-xs text-warm">這個瀏覽器不支援語音播放，請看文字指令。</p>}
        {note && <p className="mt-2 text-xs text-red-700">{note}</p>}
      </div>

      <div className="mt-5 flex items-center justify-center gap-10">
        <Link to="/gallery" className="text-sm text-warm">🖼️ 相簿</Link>
        <button onClick={capture} disabled={cam.state !== 'on'} aria-label="快門"
          className="h-20 w-20 rounded-full border-4 border-gold bg-blush shadow-md active:scale-95 disabled:opacity-40" />
        <button onClick={() => { cam.stop(); stopSay(); nav('/') }} className="text-sm text-warm">結束</button>
      </div>

      {shot && (
        <div className="fixed inset-0 z-10 flex flex-col bg-black/90 p-4">
          <img src={shot.url} alt="預覽" className="min-h-0 flex-1 rounded-2xl object-contain" />
          <div className="mx-auto mt-4 grid w-full max-w-md grid-cols-3 gap-3 text-sm">
            <button className="rounded-xl bg-white/20 py-3 text-white" onClick={closeShot}>重拍</button>
            <button className="rounded-xl bg-white/20 py-3 text-white" onClick={() => saveToDevice(shot.blob, `wifeshot-${Date.now()}.jpg`).catch(() => {})}>存到相簿</button>
            <button className="rounded-xl bg-gold py-3 font-medium text-brown" onClick={keep}>保留・下一張</button>
          </div>
        </div>)}
    </div>
  )
}
