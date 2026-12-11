import type { Pose, PoseCategory } from '@/types/content';
import { toPose } from './helpers';
import { rowsA } from './rows-a';
import { rowsB } from './rows-b';

export const poses: Pose[] = [...rowsA, ...rowsB].map(toPose);

export const poseById = new Map(poses.map((p) => [p.pose_id, p]));

export const poseCategoryLabels: Record<PoseCategory, string> = {
  standing: '站姿', sitting: '坐姿', walking: '走姿', lookBack: '回眸',
  half: '半身', closeup: '特寫', hands: '手部動作', interaction: '互動姿勢',
};
