import { useState } from 'react';
import { diagnosePose, type DiagStep } from '@/services/pose/diagnose';
import { poseModelStore } from '@/services/pose/modelStore';

const icon = { ok: '✓', fail: '✗', skipped: '–' } as const;

/** Runs the on-device pose check stage by stage on THIS phone and says which stage broke. Nothing leaves the device except fetching the app's own files. */
export function PoseDiagnosis() {
  const [steps, setSteps] = useState<DiagStep[] | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setSteps(null);
    try {
      setSteps(await diagnosePose({ store: poseModelStore, selfTest: async () => (await import('@/services/pose/landmarker')).selfTestEngine() }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-testid="pose-diagnosis" aria-label="姿勢功能診斷" className="mt-6 rounded-2xl bg-white/70 p-4">
      <p className="font-semibold">姿勢功能診斷</p>
      <p className="mt-1 text-sm text-stone">檢查相機的即時姿勢提示在這支手機上能不能用：模型檔、MediaPipe 執行檔、實際跑一次。不會用到相機，也不上傳任何東西。</p>
      <button type="button" data-testid="pose-diagnosis-run" disabled={busy} onClick={() => void run()} className="mt-3 rounded-full bg-cocoa px-5 py-2.5 text-sm font-semibold text-cream disabled:opacity-40">{busy ? '檢查中…' : '開始檢查'}</button>
      {steps ? (
        <ol data-testid="pose-diagnosis-steps" className="mt-3 space-y-2 text-sm">
          {steps.map((s) => (
            <li key={s.id} data-step={s.id} data-status={s.status} className="rounded-xl bg-white/60 p-2">
              <p className="font-medium"><span aria-hidden>{icon[s.status]}</span> {s.label}<span className="sr-only">：{s.status === 'ok' ? '通過' : s.status === 'fail' ? '失敗' : '略過'}</span></p>
              <p className="mt-0.5 text-xs leading-relaxed text-cocoa-soft">{s.detail}</p>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
