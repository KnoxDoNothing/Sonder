import { useCallback, useEffect, useRef, useState } from 'react'

export type Facing = 'environment' | 'user'

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const on = useRef(false)
  const facingRef = useRef<Facing>('environment')
  const [state, setState] = useState<'idle' | 'starting' | 'on' | 'error'>('idle')
  const [error, setError] = useState('')
  const [facing, setFacing] = useState<Facing>('environment')

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())   // 釋放 MediaStream
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    on.current = false
    setState('idle')
  }, [])

  const start = useCallback(async (f: Facing) => {
    stop(); setState('starting'); setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'Unsupported' })
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: f }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false
      })
      streamRef.current = s
      const v = videoRef.current!
      v.srcObject = s
      await v.play()
      facingRef.current = f; setFacing(f); on.current = true; setState('on')
    } catch (e) {
      const n = (e as Error).name
      streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null
      setError(
        n === 'NotAllowedError' ? '相機權限被拒絕。請到「設定 > Safari > 相機」改為允許，再回來重試。'
        : n === 'NotFoundError' ? '找不到相機。'
        : n === 'NotReadableError' ? '相機正被其他 App 使用，請先關閉後重試。'
        : n === 'Unsupported' ? '這個瀏覽器不支援相機，或網址不是 HTTPS。'
        : `無法開啟相機（${n}）。`)
      setState('error')
    }
  }, [stop])

  const flip = useCallback(() => start(facingRef.current === 'user' ? 'environment' : 'user'), [start])

  // Safari 切到背景 / 離開頁面：釋放相機，回來時自動恢復
  useEffect(() => {
    let was = false
    const h = () => {
      if (document.hidden) { was = on.current; stop() }
      else if (was) { was = false; start(facingRef.current) }
    }
    document.addEventListener('visibilitychange', h)
    return () => { document.removeEventListener('visibilitychange', h); stop() }
  }, [start, stop])

  /** 依畫面上實際看到的範圍（object-cover）裁切，拍到的就是看到的。 */
  const capture = useCallback((): Promise<Blob | null> => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return Promise.resolve(null)
    const vw = v.videoWidth, vh = v.videoHeight, r = v.clientWidth / v.clientHeight
    let sw = vw, sh = vw / r
    if (sh > vh) { sh = vh; sw = vh * r }
    const c = document.createElement('canvas')
    c.width = Math.round(sw); c.height = Math.round(sh)
    c.getContext('2d')!.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, c.width, c.height)
    return new Promise(res => c.toBlob(res, 'image/jpeg', 0.92))
  }, [])

  return { videoRef, state, error, facing, start, stop, flip, capture }
}
