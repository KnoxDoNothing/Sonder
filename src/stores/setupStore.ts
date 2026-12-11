import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SceneId, StyleId } from '@/types/content';

export type ShootingGoal = 'memory' | 'travel' | 'social' | 'outfit';

export const goalLabels: Record<ShootingGoal, string> = {
  memory: '約會紀念',
  travel: '旅行紀錄',
  social: '社群貼文',
  outfit: '穿搭全身照',
};

interface SetupState {
  sceneId: SceneId | null;
  styleId: StyleId | null;
  goal: ShootingGoal;
  taskIndex: number;
  confirmedTaskIds: string[];
  shotTaskIds: string[];
  setScene: (id: SceneId) => void;
  setStyle: (id: StyleId) => void;
  setGoal: (g: ShootingGoal) => void;
  setTaskIndex: (i: number) => void;
  completeTask: (taskId: string) => void;
  markShot: (taskId: string) => void;
  resetSession: () => void;
}

export const useSetupStore = create<SetupState>()(
  persist(
    (set) => ({
      sceneId: null,
      styleId: null,
      goal: 'memory',
      taskIndex: 0,
      confirmedTaskIds: [],
      shotTaskIds: [],
      setGoal: (goal) => set({ goal }),
      setScene: (sceneId) => set({ sceneId, taskIndex: 0, confirmedTaskIds: [], shotTaskIds: [] }),
      setStyle: (styleId) => set({ styleId, taskIndex: 0 }),
      setTaskIndex: (taskIndex) => set({ taskIndex }),
      completeTask: (taskId) =>
        set((s) => ({ confirmedTaskIds: s.confirmedTaskIds.includes(taskId) ? s.confirmedTaskIds : [...s.confirmedTaskIds, taskId] })),
      markShot: (taskId) => set((s) => ({ shotTaskIds: s.shotTaskIds.includes(taskId) ? s.shotTaskIds : [...s.shotTaskIds, taskId] })),
      resetSession: () => set({ sceneId: null, styleId: null, goal: 'memory', taskIndex: 0, confirmedTaskIds: [], shotTaskIds: [] }),
    }),
    { name: 'wifeshot-setup' },
  ),
);
