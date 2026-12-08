# WifeShot — Phase 1

```bash
npm install
npm test          # 資料與計畫產生器測試
npm run dev       # 開發（相機需 HTTPS，見下）
npm run build && npm run preview
```
**iPhone 測試**：`getUserMedia` 只在 HTTPS（或 localhost）可用。最快方式：部署到 Vercel（已附 vercel.json），
用 iPhone Safari 開網址 → 分享 → 加入主畫面。
