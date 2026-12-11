import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ReferenceMode = 'float' | 'top-bottom' | 'side-by-side' | 'overlay';

interface SettingsState {
  introSeen: boolean;
  /** User has pressed the explicit "open camera" button once; later visits start the camera directly. */
  cameraPrimed: boolean;
  installHintDismissed: boolean;
  /** Consent flags. Both default to false; nothing is uploaded in Phase 1. */
  consentAiUpload: boolean;
  consentCloudBackup: boolean;
  /** Allows asking the server for a generic reference photo (sends only pose/scene/style codes, no photo). */
  consentTargetGeneration: boolean;
  /** When the user agreed to cloud backup (local record only). */
  cloudConsentAt: number | null;
  /** Back up each new photo automatically. Only effective while cloud consent is on. */
  autoBackup: boolean;
  /** How the target photo is shown next to the live camera. */
  referenceMode: ReferenceMode;
  /** Opacity of the overlay mode (0.15–0.85). */
  overlayOpacity: number;
  /** On-device pose checks on the live preview (nothing is uploaded). */
  liveChecks: boolean;
  /** Read the one or two most important commands aloud. */
  voiceHints: boolean;
  /** Take the photo by itself (after a countdown) when the pose has been in place for a moment. Off unless switched on. */
  autoShutter: boolean;
  setReferenceMode: (m: ReferenceMode) => void;
  setOverlayOpacity: (v: number) => void;
  setLiveChecks: (v: boolean) => void;
  setVoiceHints: (v: boolean) => void;
  setAutoShutter: (v: boolean) => void;
  markIntroSeen: () => void;
  setCameraPrimed: () => void;
  dismissInstallHint: () => void;
  setConsentAiUpload: (v: boolean) => void;
  setConsentCloudBackup: (v: boolean) => void;
  setConsentTargetGeneration: (v: boolean) => void;
  setAutoBackup: (v: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      introSeen: false,
      cameraPrimed: false,
      installHintDismissed: false,
      consentAiUpload: false,
      consentCloudBackup: false,
      consentTargetGeneration: false,
      cloudConsentAt: null,
      autoBackup: false,
      referenceMode: 'float',
      overlayOpacity: 0.4,
      liveChecks: true,
      voiceHints: false,
      autoShutter: false,
      setReferenceMode: (referenceMode) => set({ referenceMode }),
      setOverlayOpacity: (v) => set({ overlayOpacity: Math.min(0.85, Math.max(0.15, Number.isFinite(v) ? v : 0.4)) }),
      setLiveChecks: (liveChecks) => set({ liveChecks }),
      setVoiceHints: (voiceHints) => set({ voiceHints }),
      setAutoShutter: (autoShutter) => set({ autoShutter }),
      markIntroSeen: () => set({ introSeen: true }),
      setCameraPrimed: () => set({ cameraPrimed: true }),
      dismissInstallHint: () => set({ installHintDismissed: true }),
      setConsentAiUpload: (consentAiUpload) => set({ consentAiUpload }),
      setConsentCloudBackup: (consentCloudBackup) =>
        set({ consentCloudBackup, cloudConsentAt: consentCloudBackup ? Date.now() : null, ...(consentCloudBackup ? {} : { autoBackup: false }) }),
      setConsentTargetGeneration: (consentTargetGeneration) => set({ consentTargetGeneration }),
      setAutoBackup: (autoBackup) => set({ autoBackup }),
    }),
    { name: 'wifeshot-settings' },
  ),
);
