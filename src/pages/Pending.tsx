import { PhasePending } from '@/components/ui';

export const EnvironmentAnalysis = () => (
  <PhasePending title="環境分析" phase={4} what={['拍一張環境照，分析光線方向與背景', '建議站位與景別', '需要雲端 AI，並先經過你的同意']} instead={{ to: '/plan', label: '先看拍攝計畫' }} />
);
export const CompositionCheck = () => (
  <PhasePending title="構圖檢查" phase={4} what={['檢查頭頂留白、腳是否被切掉、人物位置', '轉成「往後退半步」這類簡單指令']} />
);
export const PhotoAnalysis = () => (
  <PhasePending title="照片分析" phase={5} what={['依實際照片評分：構圖、光線、清晰度、背景、表情、姿勢', '評分只是參考值，無法判斷時顯示「無法判斷」']} />
);
export const PhotoCompare = () => (
  <PhasePending title="照片比較" phase={5} what={['同一組照片互相比較，挑出最好的一張']} />
);
