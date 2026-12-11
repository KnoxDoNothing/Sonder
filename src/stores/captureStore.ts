import { create } from 'zustand';
import type { CapturedImage } from '@/types/photo';
import type { PhotoContext } from '@/services/storage/photoRepo';

/** A freshly captured, not-yet-saved photo. Deliberately NOT persisted (large, and the user hasn't kept it). */
interface CaptureState {
  pending: { image: CapturedImage; context: PhotoContext } | null;
  setPending: (image: CapturedImage, context: PhotoContext) => void;
  clear: () => void;
}

export const useCaptureStore = create<CaptureState>()((set) => ({
  pending: null,
  setPending: (image, context) => set({ pending: { image, context } }),
  clear: () => set({ pending: null }),
}));
