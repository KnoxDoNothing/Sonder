import type { BodyDirection, CameraPosition, HeadDirection, ShotType } from '@/types/content';

export const bodyLabel: Record<BodyDirection, string> = {
  front: '正面朝向鏡頭',
  threeQuarter: '身體斜 45 度（三七側）',
  side: '身體側面朝向鏡頭',
  back: '背對鏡頭',
};

export const headLabel: Record<HeadDirection, string> = {
  camera: '看向鏡頭',
  left: '頭轉向左邊',
  right: '頭轉向右邊',
  down: '視線往下看',
  up: '抬頭往上看',
  away: '看向遠方，不看鏡頭',
  partner: '看著對方',
};

export const cameraLabel: Record<CameraPosition, string> = {
  eyeLevel: '手機舉到她的眼睛高度',
  low: '手機放低，約膝蓋到腰的高度，往上拍',
  high: '手機舉高過眼睛，微微往下拍',
  waist: '手機放在腰部高度',
  chest: '手機拿在胸口高度',
};

export const shotLabel: Record<ShotType, string> = {
  closeup: '特寫（臉部）',
  half: '半身',
  threeQuarter: '七分身',
  full: '全身',
  wide: '遠景（含環境）',
};
