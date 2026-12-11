# Real-iPhone test checklist (manual, required before calling Phase 2 verified)

The automated suite uses Chromium's synthetic camera. It proves the code path (stream → canvas → JPEG → IndexedDB) but **not** iOS Safari behaviour. Run this on a physical iPhone over HTTPS (e.g. a Vercel preview URL; `getUserMedia` does not work over plain http except localhost). Record iOS version and result for each line.

## Camera
- [ ] First visit: tapping 開啟相機 shows the iOS permission prompt; Allow → live preview, upright, not stretched.
- [ ] Rear camera is the default; 切換 shows the front camera, preview is mirrored; the **saved** photo is not mirrored.
- [ ] Portrait only; rotate the phone: preview and grid stay aligned with the picture.
- [ ] Grid lines sit exactly on the visible frame (no letterbox mismatch).
- [ ] Shutter saves a JPEG; check its pixel size in Photos/Files (expected: the video stream size, likely 1080×1920 or 1920×1080, **not** the sensor's full resolution).
- [ ] Countdown 3/5/10 works; tap shutter during countdown cancels.
- [ ] Deny permission: message points to Settings; after enabling in Settings → Safari → Camera, 重試 works.
- [ ] Lock phone / switch to another app mid-preview, return: camera resumes or shows 相機已暫停 → 重新開啟 works. Green camera indicator turns off while away.
- [ ] Receive a phone call or FaceTime while previewing: shows paused state, recoverable.
- [ ] Leave the camera page: the camera indicator in the status bar turns off.

## Storage
- [ ] Save 10+ photos; gallery thumbnails load; open detail shows full image; delete works.
- [ ] Kill Safari and reopen: photos still there.
- [ ] **Installed** (Add to Home Screen) and **non-installed** Safari: note whether data survives a week of non-use (iOS may evict site data).
- [ ] Settings → 要求瀏覽器保留: note the reported result and whether storage numbers look plausible.
- [ ] Private Browsing: gallery shows an error rather than crashing.

## Share / export
- [ ] Detail → 分享: iOS share sheet opens with the image; 儲存影像 puts it in Photos at full saved quality.
- [ ] Share 5+ photos at once from 分享到社群.
- [ ] Cancelling the sheet shows no error.

## PWA
- [ ] Add to Home Screen from Safari; icon and name correct; launches without browser chrome.
- [ ] In the installed app: camera permission — does it re-prompt on every launch? (known iOS behaviour to verify)
- [ ] Airplane mode after first load: app opens, pose images show, a photo can be taken and saved.
- [ ] Status bar / safe areas: nothing hidden behind the notch or home indicator; bottom nav clear of the home bar.

## Phase 4: target photo, live check, AI (needs docs/cloud-setup.md step 7 and the pose model)
Before testing: run `npm run fetch:pose-model` (or put `pose_landmarker_lite.task` in `public/models/`) and rebuild.
- [ ] Task screen, consent card: "允許並產生目標照片" → after ~10–60 s a portrait picture appears. Look at it: does it show the right scene, style, pose, light direction? Note which tasks are wrong (quality has never been checked).
- [ ] Pinch/double-tap the picture in the viewer; the picture is sharp enough to copy a pose from.
- [ ] Airplane mode on a task you have seen before: the picture still shows (device copy).
- [ ] Camera: the four layouts (浮動 / 上下 / 左右 / 疊圖) on a real iPhone: which is usable? Overlay opacity slider responds smoothly.
- [ ] Live commands: with the pose model present, do 1–2 short commands appear, stay stable (no flicker), and disappear when fixed? Check mirrored front camera: are left/right commands correct on screen?
- [ ] MediaPipe on iOS Safari: does the model load (GPU delegate or CPU fallback)? Frame rate and heat after 5 minutes? Does leaving the page stop it (battery)?
- [ ] Phone-tilt command: tap to allow motion sensors; does it match the real tilt?
- [ ] Voice hints (settings): speak only the current command, not repeated every frame.
- [ ] AI deep check: the confirm dialog shows the two exact pictures; cancel sends nothing; confirm returns commands in ≤ ~10 s; a second press asks again. Check the function logs: no image data.
- [ ] After the shot: compare, verdict, retouch suggestions; Beauty Studio entry says it is not built.
- [ ] Cost: after a session, check the OpenAI usage page against the number of targets generated.

## Phase 5: sample photos, environment analysis, camera AI (needs docs/cloud-setup.md step 7)
- [ ] **Google sign-in (needs cloud-setup step 8):** 隱私設定 → 帳號 → 用 Google 登入. Does the redirect to Google and back work in Safari and in the installed Home-Screen app (standalone PWAs can lose the return trip: check)? After return the email shows. From an anonymous identity: backups still listed (same user id). Sign out and in again: same data. With `AI_REQUIRE_SIGN_IN=true`: a guest gets the "請先登入" message, a signed-in user does not.
- [ ] **Pose model + MediaPipe (the part never verified):** 設定 → 姿勢功能診斷 → 開始檢查. All three steps should be ✓ on the iPhone (note GPU vs CPU and the timings). If the model step fails on the deployed site, open `https://<your-domain>/models/pose_landmarker_lite.task` in Safari: it should download ~6 MB, not show a web page. Then in the camera: stand in frame, do commands appear, is "✓ 姿勢到位" shown, how hot does the phone get?
- [ ] 範例照片: open the page (nothing is generated by opening it). "產生缺少的 N 張" with the Cloudflare source: how long per picture, how many before the free allowance stops it (the app should show the "額度用完" message, not hang). Look at the pictures: right scene, style, pose, light? What aspect ratio does Cloudflare return?
- [ ] 複製提示詞 → paste into your own Gemini / ChatGPT → save the image to Photos → 匯入照片: does the iOS file picker offer Photos? Is the imported picture used on the task screen and in the camera?
- [ ] Environment analysis: take a photo of a place with "拍一張環境照" (does the iPhone offer the camera?), read the confirm dialog (provider note correct?), send. Are light direction and clutter plausible? Try a backlit and a dim place.
- [ ] Camera → "下載姿勢模型": does the download work on your network (CORS from storage.googleapis.com is assumed, not verified)? After it: do commands appear? Airplane mode afterwards: still works (stored copy)?
- [ ] Light advice: cover the lens partly / stand with a window behind her: do "偏暗" / "像逆光" appear, and disappear when fixed? Are they too eager?
- [ ] "✓ 姿勢到位" appears only when steady for ~1.5 s with no position command. Auto-shutter (switch on): countdown of ≥ 3 s starts once; moving cancels it; it does not shoot again until she has left the pose; off by default.
- [ ] After saving: "下一個任務" opens the next task; the last one returns to the plan.
- [ ] Settings → delete imported photos / clear all local data removes them.

## Real cloud project (needs docs/cloud-setup.md done first)
- [ ] Enabling backup creates exactly one anonymous user (Supabase dashboard → Auth → Users shows `is_anonymous`).
- [ ] 立即備份 uploads files into `photos/<user uid>/…` and rows appear in `photos` with `byte_size` matching the file; `functions.invoke('cloud/backup')` reaches the function (check function logs).
- [ ] A second device/browser with its own identity cannot read the first one's rows or files (try the REST URL and a Storage signed URL with the wrong token).
- [ ] Unauthenticated requests to `rest/v1/photos` and to the bucket are rejected.
- [ ] Delete one cloud copy, delete both, and delete ALL cloud data: files, rows, profile and the Auth user disappear.
- [ ] Airplane mode mid-backup: photo shows 備份失敗, retry works.
- [ ] Anonymous sign-ups with CAPTCHA enabled still work from the installed PWA.
- [ ] Clear Safari website data, reopen: the app reports the lost identity honestly and offers delete-all (which cannot reach the old data — confirm what the user sees).
