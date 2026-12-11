import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCamera } from '@/hooks/useCamera';
import { useGoBack } from '@/hooks/useGoBack';
import { useTargetTask } from '@/hooks/useTargetTask';
import { usePoseGuide } from '@/hooks/usePoseGuide';
import { useDeviceRoll } from '@/hooks/useDeviceRoll';
import { useSpeaker } from '@/hooks/useSpeaker';
import { useAiCompare } from '@/hooks/useAiCompare';
import { captureFrame } from '@/services/camera/capture';
import { AutoShutter } from '@/services/pose/ready';
import { installPoseModel } from '@/services/pose/installModel';
import { cameraErrorMessage } from '@/services/camera/errors';
import { useCaptureStore } from '@/stores/captureStore';
import { useSetupStore } from '@/stores/setupStore';
import { useSettingsStore, type ReferenceMode } from '@/stores/settingsStore';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';
import { planTasks } from '@/features/coach/plan';
import { buildInstructions } from '@/features/coach/instructions';
import { ImageViewer } from '@/components/ImageViewer';
import { AiConfirmDialog, DifferenceList, MockBanner } from '@/components/AiCompareUi';

const TIMERS = [0, 3, 5, 10] as const;
const targetLabel = { husband: '給老公', wife: '給老婆', both: '給兩個人' } as const;
const MODES: { id: ReferenceMode; label: string }[] = [
  { id: 'float', label: '浮動' },
  { id: 'top-bottom', label: '上下' },
  { id: 'side-by-side', label: '左右' },
  { id: 'overlay', label: '疊圖' },
];

export function CameraStudio() {
  const navigate = useNavigate();
  const goBack = useGoBack();
  const { videoRef, status, error, facing, videoSize, start, stop, switchFacing } = useCamera('environment');
  const setPending = useCaptureStore((s) => s.setPending);
  const { sceneId, styleId, taskIndex } = useSetupStore();
  const { cameraPrimed, setCameraPrimed, referenceMode, setReferenceMode, overlayOpacity, setOverlayOpacity, liveChecks, setLiveChecks, voiceHints, setVoiceHints, autoShutter, setAutoShutter } = useSettingsStore();

  const [grid, setGrid] = useState(true);
  const [showPose, setShowPose] = useState(false);
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [captureError, setCaptureError] = useState(false);
  const [hint, setHint] = useState<number | null>(null);
  const [freeMode, setFreeMode] = useState(false);
  const [viewer, setViewer] = useState(false);
  const [modelBusy, setModelBusy] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const autoRef = useRef(new AutoShutter());
  const autoStarted = useRef(false);

  const scene = sceneId ? sceneById.get(sceneId) : undefined;
  const style = styleId ? styleById.get(styleId) : undefined;
  const plan = useMemo(() => (scene && style ? planTasks(scene, style) : []), [scene, style]);
  const current = plan[taskIndex];
  const steps = useMemo(() => (current && scene && style ? buildInstructions(current.pose, style, scene) : []), [current, scene, style]);
  const defaultHint = Math.max(0, steps.findIndex((s) => s.id.endsWith('-husband-camera')));
  const ins = steps.length ? steps[(hint ?? defaultHint) % steps.length] : null;

  // A task is "formal" shooting: it needs a real, decoded target photo. Without a task the camera is the plain free camera.
  const { state: targetState, ready: targetReady, imageUrl: targetUrl, retry } = useTargetTask(current, scene, style);
  const formal = !!current && !freeMode;
  const referenceOk = formal && !!targetReady && !!targetUrl;

  const mirrored = facing === 'user';
  const live = status === 'live';
  const roll = useDeviceRoll();
  const guide = usePoseGuide({
    videoRef,
    enabled: live && referenceOk && liveChecks,
    shotType: current?.task.shotType ?? 'half',
    mirrored,
    target: targetReady?.image ?? null,
    rollDeg: roll.roll,
  });
  const speaker = useSpeaker(voiceHints);
  const aiCheck = useAiCompare('live');

  const topCommand = guide.commands[0]?.text;
  useEffect(() => { if (topCommand) speaker.say(topCommand); }, [topCommand, speaker]);
  const aiTop = aiCheck.data?.result.differences[0]?.command;
  useEffect(() => { if (aiTop) speaker.say(aiTop); }, [aiTop, speaker]);

  // After the user has explicitly opened the camera once, later visits start directly. A task whose target photo is not ready
  // keeps the camera off: nothing is streamed behind the "target not ready" card.
  const canStart = !formal || referenceOk;
  useEffect(() => {
    if (cameraPrimed && canStart && status === 'idle') void start('environment');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start only when allowed and idle
  }, [cameraPrimed, canStart, status]);

  const openFirstTime = () => {
    setCameraPrimed();
    void start('environment');
  };

  const shoot = useCallback(async () => {
    const v = videoRef.current;
    if (!v || busy) return;
    setBusy(true);
    setCaptureError(false);
    try {
      const image = await captureFrame(v);
      setPending(image, { facing, sceneId: sceneId ?? undefined, styleId: styleId ?? undefined, taskId: current?.task.id, poseId: current?.pose.pose_id });
      navigate('/preview');
    } catch {
      setCaptureError(true);
      setBusy(false);
    }
  }, [videoRef, busy, setPending, facing, sceneId, styleId, current, navigate]);

  // Leaving "live" (hidden, paused, error) cancels a running countdown.
  if (countdown !== null && status !== 'live') setCountdown(null);

  // Ticks once per second; the shot fires when the last second ends. There is no "0" state.
  useEffect(() => {
    if (countdown === null) return;
    const id = setTimeout(() => {
      if (countdown <= 1) {
        setCountdown(null);
        void shoot();
      } else {
        setCountdown(countdown - 1);
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [countdown, shoot]);

  /** Downloads the pose model inside the app (only on the button press), then starts the on-device checks. */
  const downloadModel = async () => {
    setModelBusy(true);
    setModelError(null);
    const r = await installPoseModel();
    setModelBusy(false);
    if (r.ok) guide.reload();
    else setModelError(r.kind === 'model-invalid' ? '下載到的檔案不是有效的模型，請稍後再試。' : '下載失敗（沒有網路，或儲存空間不足）。');
  };

  // Optional auto-shutter: when the pose has been in place for a moment, a countdown of at least 3 s starts. Losing the pose
  // cancels that countdown. It never fires twice for the same "in place" period.
  const stateRef = useRef({ ready: false, blocked: false, enabled: false });
  useEffect(() => {
    stateRef.current = { ready: guide.ready, blocked: busy || countdown !== null || aiCheck.stage !== 'idle' || !live, enabled: autoShutter && guide.status === 'ready' };
  });
  useEffect(() => {
    if (!autoShutter) return;
    const id = setInterval(() => {
      const s = stateRef.current;
      if (autoRef.current.shouldFire(Date.now(), s.ready, s.enabled, s.blocked)) {
        autoStarted.current = true;
        setCountdown(Math.max(3, timer));
      }
    }, 400);
    return () => clearInterval(id);
  }, [autoShutter, timer]);
  useEffect(() => {
    if (countdown === null) { autoStarted.current = false; return; }
    if (autoStarted.current && !guide.ready) { setCountdown(null); autoStarted.current = false; }
  }, [guide.ready, countdown]);
  useEffect(() => { if (!autoShutter) autoRef.current.reset(); }, [autoShutter]);

  const onShutter = () => {
    autoStarted.current = false;
    if (countdown !== null) return setCountdown(null);
    if (timer > 0) setCountdown(timer);
    else void shoot();
  };

  /** "AI 深度檢查": grab ONE still, show it for confirmation. Nothing is sent yet. */
  const deepCheck = async () => {
    const v = videoRef.current;
    if (!v || !targetReady || aiCheck.stage === 'preparing') return;
    try {
      const still = await captureFrame(v);
      await aiCheck.prepare({
        actual: new Blob([still.data], { type: still.mime }),
        target: new Blob([targetReady.image.bytes], { type: targetReady.image.mime }),
        mirrorActual: mirrored, // the AI sees what the screen shows
      });
    } catch {
      setCaptureError(true);
    }
  };
  const sendDeepCheck = () => {
    if (!current || !targetReady) return;
    void aiCheck.confirm({ sceneId: current.task.sceneId, styleId: styleId!, shotType: current.task.shotType, targetIsGenerated: targetReady.source === 'ai-generated' });
  };

  const ar = videoSize && videoSize.w && videoSize.h ? videoSize.w / videoSize.h : 3 / 4;
  const btn = 'grid h-11 min-w-11 place-items-center rounded-full bg-black/40 px-3 text-sm text-white backdrop-blur';
  const split = referenceOk && (referenceMode === 'top-bottom' || referenceMode === 'side-by-side');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" data-testid="camera-studio">
      <div className="safe-top flex items-center justify-between gap-2 px-3 pb-2 pt-2">
        <button type="button" aria-label="離開相機" className={btn} onClick={goBack}>✕</button>
        <div className="flex items-center gap-2">
          <button type="button" aria-pressed={grid} className={btn} onClick={() => setGrid(!grid)}>九宮格</button>
          <button type="button" className={btn} aria-label={`倒數 ${timer} 秒`} onClick={() => setTimer(TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length])}>
            {timer === 0 ? '倒數關' : `倒數 ${timer}s`}
          </button>
          {current ? <button type="button" aria-pressed={showPose} className={btn} onClick={() => setShowPose(!showPose)}>示意圖</button> : null}
        </div>
      </div>

      {referenceOk ? (
        <div className="flex items-center gap-1.5 overflow-x-auto px-3 pb-2" role="group" aria-label="目標照片對照方式">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={referenceMode === m.id} data-testid={`reference-mode-${m.id}`} onClick={() => setReferenceMode(m.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm ${referenceMode === m.id ? 'bg-white text-black' : 'bg-white/15 text-white'}`}>{m.label}</button>
          ))}
          {referenceMode === 'overlay' ? (
            <label className="ml-1 flex shrink-0 items-center gap-2 text-xs text-white/80">
              透明度
              <input type="range" min={15} max={85} step={5} value={Math.round(overlayOpacity * 100)} aria-label="疊圖透明度" data-testid="overlay-opacity"
                onChange={(e) => setOverlayOpacity(Number(e.target.value) / 100)} className="w-24" />
            </label>
          ) : null}
        </div>
      ) : null}

      <div className={`flex min-h-0 flex-1 ${referenceMode === 'top-bottom' ? 'flex-col' : 'flex-row'}`}>
        {split && targetUrl ? (
          <div data-testid="reference-split" className={`relative min-h-0 min-w-0 shrink-0 bg-black ${referenceMode === 'top-bottom' ? 'h-[38%]' : 'w-[40%]'}`}>
            <button type="button" aria-label="放大目標照片" onClick={() => setViewer(true)} className="absolute inset-0">
              <img src={targetUrl} alt="目標照片" data-testid="reference-image" className="h-full w-full object-contain" />
            </button>
            <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[11px]">目標</span>
          </div>
        ) : null}

        <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
          {/* Largest box with the stream's aspect ratio that fits the pane, so the grid, the overlay and the saved photo match what is shown. */}
          <div className="relative" style={{ aspectRatio: ar, width: `min(100cqw, calc(100cqh * ${ar}))` }}>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              data-testid="camera-video"
              className={`h-full w-full bg-black object-contain ${live ? '' : 'invisible'}`}
              style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
            />
            {live && referenceOk && referenceMode === 'overlay' && targetUrl ? (
              <img src={targetUrl} alt="" aria-hidden data-testid="reference-overlay" className="pointer-events-none absolute inset-0 h-full w-full object-contain" style={{ opacity: overlayOpacity }} />
            ) : null}
            {live && grid ? (
              <div aria-hidden data-testid="camera-grid" className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/50" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/50" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/50" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/50" />
              </div>
            ) : null}
            {live && referenceOk && referenceMode === 'float' && targetUrl ? (
              <button type="button" aria-label="放大目標照片" data-testid="reference-float" onClick={() => setViewer(true)} className="absolute left-2 top-2 w-[30%] overflow-hidden rounded-xl border-2 border-white/80 shadow-lg">
                <img src={targetUrl} alt="目標照片" className="block w-full" />
                <span className="absolute bottom-0 left-0 rounded-tr bg-black/55 px-1.5 text-[10px]">目標</span>
              </button>
            ) : null}
            {live && current && showPose ? (
              <img src={current.pose.reference_image} alt={`${current.pose.name}示意圖`} className="absolute right-2 top-2 w-16 rounded-xl opacity-80" />
            ) : null}
            {countdown !== null ? (
              <div aria-live="assertive" data-testid="countdown" className="absolute inset-0 grid place-items-center font-display text-[120px] font-semibold text-white drop-shadow-lg">{countdown}</div>
            ) : null}
          </div>

          {formal && !referenceOk ? (
            <div className="absolute inset-0 z-10 grid place-items-center bg-black/80 p-6" data-testid="camera-gate">
              <div className="max-w-sm rounded-3xl bg-cream p-6 text-cocoa">
                <p className="font-display text-xl font-semibold">{targetState.status === 'failed' ? '目標照片還沒準備好' : '正在準備目標照片…'}</p>
                <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">這個任務要先有真的目標照片，才能對照著拍。{targetState.status === 'failed' ? '請回到任務頁處理（重試或允許產生）。' : ''}</p>
                <div className="mt-5 space-y-2">
                  {targetState.status === 'failed' ? <Link to="/task" className="block w-full rounded-full bg-cocoa px-6 py-3.5 text-center font-semibold text-cream">回到任務頁</Link> : null}
                  {targetState.status === 'failed' && targetState.reason !== 'consent' ? <button type="button" onClick={retry} className="w-full rounded-full border border-cocoa/20 px-6 py-3 text-cocoa">重試</button> : null}
                  <button type="button" onClick={() => setFreeMode(true)} className="w-full rounded-full border border-cocoa/20 px-6 py-3 text-cocoa">自由拍攝（不對照目標）</button>
                </div>
              </div>
            </div>
          ) : null}

          {!formal || referenceOk ? (
            <>
              {status === 'idle' || status === 'starting' ? (
                <div className="absolute inset-0 grid place-items-center p-6">
                  <div className="max-w-sm rounded-3xl bg-cream p-6 text-cocoa">
                    <p className="font-display text-xl font-semibold">{status === 'starting' ? '正在開啟相機…' : '需要使用相機'}</p>
                    <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">相機畫面只在這支手機上處理，不會上傳。拍下的照片預設存在這支手機裡。</p>
                    {status === 'idle' ? (
                      <button type="button" onClick={openFirstTime} className="mt-5 w-full rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream">開啟相機</button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {status === 'paused' ? (
                <div className="absolute inset-0 grid place-items-center p-6">
                  <div className="max-w-sm rounded-3xl bg-cream p-6 text-cocoa">
                    <p className="font-display text-xl font-semibold">相機已暫停</p>
                    <p className="mt-2 text-sm text-cocoa-soft">可能是切換了 App 或相機被其他程式使用。</p>
                    <button type="button" onClick={() => void start(facing)} className="mt-5 w-full rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream">重新開啟</button>
                  </div>
                </div>
              ) : null}

              {status === 'error' && error ? (
                <div className="absolute inset-0 grid place-items-center p-6">
                  <div role="alert" className="max-w-sm rounded-3xl bg-cream p-6 text-cocoa">
                    <p className="font-display text-xl font-semibold">{cameraErrorMessage[error].title}</p>
                    <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">{cameraErrorMessage[error].body}</p>
                    <button type="button" onClick={() => void start(facing)} className="mt-5 w-full rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream">重試</button>
                    <Link to="/" className="mt-3 block text-center text-sm text-gold-deep">先回首頁</Link>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {live && referenceOk ? (
        <div className="space-y-2 px-3 pt-2" data-testid="hints">
          <div aria-live="polite" data-testid="live-commands" className="rounded-2xl bg-black/60 px-3 py-2">
            {guide.status === 'ready' ? (
              guide.commands.length ? (
                <ul className="space-y-1">{guide.commands.map((c) => <li key={c.id} className="text-[16px] font-semibold leading-snug">{c.text}</li>)}</ul>
              ) : <p className="text-sm text-white/80">位置和大小都不錯</p>
            ) : (
              <p className="text-sm text-white/70">
                {!liveChecks ? '即時檢查已關閉' : guide.status === 'loading' ? '載入裝置端檢查…' : guide.status === 'unavailable' ? (guide.reason === 'runtime-failed' ? '這支手機無法執行姿勢檢查' : '尚未安裝姿勢模型，即時檢查不可用（仍可用 AI 深度檢查）') : ''}
              </p>
            )}
            {liveChecks && guide.status === 'unavailable' && guide.reason !== 'runtime-failed' ? (
              <div data-testid="model-download" className="mt-2">
                <button type="button" disabled={modelBusy} onClick={() => void downloadModel()} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
                  {modelBusy ? '下載中…' : '下載姿勢模型（約 6 MB，只需一次）'}
                </button>
                <p className="mt-1 text-[11px] text-white/60">從 Google 的官方網址下載，存在這支手機裡。下載時 Google 會看到你的網路位址；之後檢查都在手機上進行，不上傳任何畫面。</p>
                <Link to="/settings" className="mt-1 inline-block text-[11px] text-white/70 underline">在設定裡診斷姿勢功能</Link>
                {modelError ? <p role="alert" data-testid="model-error" className="mt-1 text-xs text-[#ffb4a8]">{modelError}</p> : null}
              </div>
            ) : null}
            {guide.status === 'ready' && guide.ready ? <p data-testid="ready-cue" className="mt-1 text-sm font-semibold text-[#9be29b]">✓ 姿勢到位，可以拍了</p> : null}
            {guide.status === 'ready' ? <p className="mt-1 text-[11px] text-white/50">裝置端檢查・{guide.framingSource === 'target-photo' ? '依目標照片的構圖' : '依景別的一般標準'}・不上傳</p> : null}
          </div>

          {aiCheck.data ? (
            <div data-testid="ai-result" className="rounded-2xl bg-white p-3 text-cocoa">
              <MockBanner provider={aiCheck.data.provider} />
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-gold-deep">AI 深度檢查（{Math.round(aiCheck.data.result.confidence * 100)}%）</p>
                <button type="button" onClick={aiCheck.clear} aria-label="關閉 AI 建議" className="text-xs text-stone">關閉</button>
              </div>
              <div className="mt-1"><DifferenceList result={aiCheck.data.result} /></div>
              {aiCheck.data.result.lowConfidence ? <p className="mt-1 text-xs text-stone">信心偏低，僅供參考。</p> : null}
            </div>
          ) : null}
          {aiCheck.stage === 'error' && aiCheck.error ? <p role="alert" className="rounded-2xl bg-blush px-3 py-2 text-sm text-cocoa">{aiCheck.error}</p> : null}

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button type="button" data-testid="ai-deep-check" onClick={() => void deepCheck()} disabled={aiCheck.stage === 'preparing' || aiCheck.stage === 'sending'} className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
              {aiCheck.stage === 'preparing' ? '準備中…' : aiCheck.stage === 'sending' ? '分析中…' : 'AI 深度檢查'}
            </button>
            <button type="button" aria-pressed={liveChecks} onClick={() => setLiveChecks(!liveChecks)} className={`shrink-0 rounded-full px-3 py-2 text-sm ${liveChecks ? 'bg-white/90 text-black' : 'bg-white/15'}`}>即時檢查</button>
            <button type="button" data-testid="auto-shutter" aria-pressed={autoShutter} disabled={guide.status !== 'ready'} onClick={() => setAutoShutter(!autoShutter)} className={`shrink-0 rounded-full px-3 py-2 text-sm disabled:opacity-40 ${autoShutter ? 'bg-white/90 text-black' : 'bg-white/15'}`}>自動快門</button>
            <button type="button" aria-pressed={voiceHints} disabled={!speaker.supported} onClick={() => setVoiceHints(!voiceHints)} className={`shrink-0 rounded-full px-3 py-2 text-sm disabled:opacity-40 ${voiceHints ? 'bg-white/90 text-black' : 'bg-white/15'}`}>語音</button>
            <button type="button" aria-pressed={roll.state === 'on'} onClick={() => (roll.state === 'on' ? roll.disable() : void roll.enable())} className={`shrink-0 rounded-full px-3 py-2 text-sm ${roll.state === 'on' ? 'bg-white/90 text-black' : 'bg-white/15'}`}>
              {roll.state === 'denied' ? '水平儀（未允許）' : roll.state === 'unsupported' ? '水平儀（不支援）' : '水平儀'}
            </button>
          </div>
        </div>
      ) : null}

      {live && ins && current && !referenceOk ? (
        <button type="button" onClick={() => setHint(((hint ?? defaultHint) + 1) % steps.length)} aria-label="下一則提示" className="mx-3 mt-2 rounded-2xl bg-black/55 p-3 text-left backdrop-blur">
          <span className="block text-xs text-gold">{targetLabel[ins.target]}・任務 {taskIndex + 1}/{plan.length}・{current.task.title}</span>
          <span className="mt-1 block text-[15px] leading-snug">{ins.instruction}</span>
        </button>
      ) : null}
      {live && ins && current && referenceOk ? (
        <button type="button" onClick={() => setHint(((hint ?? defaultHint) + 1) % steps.length)} aria-label="下一則提示" className="mx-3 mt-2 rounded-2xl bg-white/10 px-3 py-2 text-left">
          <span className="block text-[11px] text-gold">{targetLabel[ins.target]}・任務 {taskIndex + 1}/{plan.length}・{current.task.title}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-white/90">{ins.instruction}</span>
        </button>
      ) : null}

      {captureError ? <p role="alert" className="bg-blush px-4 py-2 text-center text-sm text-cocoa">拍照失敗，請再按一次快門。</p> : null}

      <div className="safe-bottom flex items-center justify-between px-8 pb-4 pt-3">
        <Link to="/gallery" className={btn} aria-label="我的美照">相簿</Link>
        <button
          type="button"
          aria-label={countdown !== null ? '取消倒數' : '拍照'}
          disabled={!live || busy || (formal && !referenceOk)}
          onClick={onShutter}
          data-testid="shutter"
          className="grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-white disabled:opacity-40"
        >
          <span className={`block rounded-full bg-white ${countdown !== null ? 'h-7 w-7 rounded-md' : 'h-16 w-16'}`} />
        </button>
        <button type="button" aria-label="切換前後鏡頭" disabled={status === 'starting'} onClick={() => void switchFacing()} className={btn}>
          {facing === 'user' ? '前鏡頭' : '後鏡頭'}
        </button>
      </div>
      {live ? <button type="button" onClick={stop} className="sr-only">關閉相機</button> : null}

      {viewer && targetUrl ? <ImageViewer src={targetUrl} alt="目標照片" onClose={() => setViewer(false)} /> : null}
      {(aiCheck.stage === 'confirm' || aiCheck.stage === 'sending') && aiCheck.preview ? (
        <AiConfirmDialog preview={aiCheck.preview} kind="live" note={aiCheck.note} busy={aiCheck.stage === 'sending'} onConfirm={sendDeepCheck} onCancel={aiCheck.cancel} />
      ) : null}
    </div>
  );
}
