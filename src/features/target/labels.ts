import type { TargetFailure, TargetSource } from './types';

export const sourceLabel: Record<TargetSource, string> = {
  library: '授權範例照',
  'library-fallback': '近似範例（同場景同風格，不是這個姿勢專屬）',
  'ai-generated': 'AI 生成的示意照片（不是真實拍攝）',
  'user-imported': '你自己匯入的照片',
};

export const failureText: Record<Exclude<TargetFailure, 'consent' | 'not-generated'>, { title: string; body: string }> = {
  'not-configured': { title: '這個版本還沒有連上 AI 服務', body: '目標照片需要雲端 AI 產生，而這個版本沒有設定好雲端服務，也沒有內建的授權範例照。' },
  network: { title: '連不上網路', body: '沒辦法取得目標照片。連上網路後再試一次。' },
  busy: { title: 'AI 服務現在比較忙', body: '請稍等一下再試。' },
  'daily-cap': { title: '今天的 AI 生成量已達上限', body: '為了控制費用，每天有生成上限。明天再試，或改用內建的授權範例照。' },
  quota: { title: 'AI 圖片服務的額度暫時用完了', body: '免費額度通常每天重置，明天再試；也可以到「範例照片」複製提示詞，用你自己的 Gemini 或 ChatGPT 免費出圖後匯入。' },
  refused: { title: 'AI 沒有產生這張照片', body: 'AI 拒絕了這個請求。再試一次可能會有不同結果。' },
  timeout: { title: '產生太久了', body: '目標照片還沒準備好。再試一次。' },
  unavailable: { title: '暫時無法取得目標照片', body: '服務暫時出了問題，請稍後再試。' },
  'invalid-image': { title: '取得的圖片不能用', body: '下載到的檔案不是可顯示的照片（損壞或尺寸不對），所以沒有拿來當目標。再試一次。' },
};
