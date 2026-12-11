import { useCallback, useEffect, useState } from 'react';
import { Dialog } from '@/components/Dialog';
import { cloud } from '@/services/cloud';
import { useAiStatus } from '@/hooks/useAiStatus';
import { CloudError, cloudErrorText, type AccountInfo, type CloudErrorKind } from '@/types/cloud';

type Notice = { kind: 'ok' | 'error' | 'conflict'; text: string };

const returnText = {
  denied: '你在 Google 那邊取消了登入，沒有任何變更。',
  failed: 'Google 登入沒有完成，沒有任何變更。請再試一次。',
} as const;

/** Asks the (public, data-free) AI status. Only mounted for someone who already has a cloud identity, so a pure guest never triggers a request. */
function RequiresSignInNote() {
  const ai = useAiStatus();
  if (ai.state !== 'ok' || !ai.status.requiresSignIn) return null;
  return <p data-testid="account-required" className="mt-2 rounded-xl bg-blush p-2 text-sm">這個伺服器的 AI 功能要先用 Google 登入才能使用。</p>;
}

/** Google sign-in: who the cloud thinks this device is, and the button that upgrades or replaces it. */
export function AccountSection() {
  const configured = cloud.configured;
  const [account, setAccount] = useState<AccountInfo | null | undefined>(undefined);
  const [dialog, setDialog] = useState<'start' | 'replace' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const refresh = useCallback(async () => {
    try {
      setAccount(await cloud.getAccount());
    } catch {
      setAccount(null);
    }
  }, []);

  // Coming back from Google: finish the sign-in once, then show who we are.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const r = await cloud.completeOAuthReturn().catch(() => ({ status: 'none' }) as const);
      if (cancelled) return;
      if (r.status === 'signed-in') setNotice({ kind: 'ok', text: `已用 Google 登入${r.account.email ? `：${r.account.email}` : ''}。` });
      else if (r.status === 'error') {
        if (r.kind === 'identity-exists') setNotice({ kind: 'conflict', text: '這個 Google 帳號已經綁定過另一個身分（可能是另一支手機建立的）。' });
        else setNotice({ kind: 'error', text: returnText[r.kind] });
      }
      await refresh();
    })();
    return () => { cancelled = true; };
  }, [refresh]);

  const start = async (replaceAnonymous: boolean) => {
    setBusy(true);
    try {
      await cloud.startGoogleSignIn({ replaceAnonymous });
      // The browser is now leaving for Google; nothing more to do here.
    } catch (e) {
      setDialog(null);
      setNotice({ kind: 'error', text: cloudErrorText[(e instanceof CloudError ? e.kind : 'server') as CloudErrorKind] });
      setBusy(false);
    }
  };
  const signOut = async () => {
    setBusy(true);
    try {
      await cloud.signOutAccount();
      setNotice({ kind: 'ok', text: '已在這支手機登出。雲端資料還在，用同一個 Google 帳號再登入就能繼續管理。' });
    } catch (e) {
      setNotice({ kind: 'error', text: cloudErrorText[(e instanceof CloudError ? e.kind : 'server') as CloudErrorKind] });
    }
    setBusy(false);
    await refresh();
  };

  const who = account === undefined ? '確認中…' : account === null ? '訪客（沒有連線任何帳號）' : account.anonymous ? '匿名身分（沒有 Email）' : `Google：${account.email ?? '（沒有 Email）'}`;
  const signedIn = !!account && !account.anonymous;

  return (
    <section data-testid="account-section" aria-label="帳號" className="mt-6 rounded-2xl bg-white/70 p-4">
      <p className="font-semibold">帳號（Google 登入）</p>
      {!configured ? (
        <p className="mt-1 text-sm text-stone">這個版本還沒有連接雲端服務，所以不能登入。</p>
      ) : (
        <>
          <p className="mt-1 text-sm">目前身分：<strong data-testid="account-who">{who}</strong></p>
          <p className="mt-1 text-sm leading-relaxed text-stone">
            Google 登入只用來證明「這是你」：雲端備份換手機後仍可管理，也能滿足要求登入的 AI 伺服器。
            <strong>它不會取得你在 Gemini 或 ChatGPT 的免費額度</strong>，也不會讓 App 讀你的 Gmail 或雲端硬碟。
          </p>
          {account && !signedIn ? <RequiresSignInNote /> : null}
          {notice ? (
            <div role={notice.kind === 'ok' ? 'status' : 'alert'} data-testid="account-notice" className={`mt-2 rounded-xl p-2 text-sm ${notice.kind === 'ok' ? 'bg-[#e9f3e6]' : 'bg-blush'}`}>
              <p>{notice.text}</p>
              {notice.kind === 'conflict' ? (
                <button type="button" onClick={() => setDialog('replace')} className="mt-2 rounded-full border border-cocoa/20 bg-white/70 px-4 py-1.5 text-xs">改用這個 Google 帳號…</button>
              ) : null}
            </div>
          ) : null}
          <div className="mt-3">
            {signedIn ? (
              <button type="button" disabled={busy} onClick={() => void signOut()} className="rounded-full border border-cocoa/20 bg-white/60 px-5 py-2.5 text-sm text-cocoa disabled:opacity-40">登出（只在這支手機）</button>
            ) : (
              <button type="button" data-testid="google-sign-in" disabled={busy || account === undefined} onClick={() => setDialog('start')} className="rounded-full bg-cocoa px-5 py-2.5 text-sm font-semibold text-cream disabled:opacity-40">用 Google 登入</button>
            )}
          </div>
        </>
      )}

      {dialog === 'start' ? (
        <Dialog
          title="前往 Google 登入？"
          busy={busy}
          onClose={() => setDialog(null)}
          actions={[
            { label: busy ? '前往中…' : '前往 Google', kind: 'primary', disabled: busy, onClick: () => void start(false) },
            { label: '取消', disabled: busy, onClick: () => setDialog(null) },
          ]}
        >
          <ul className="list-disc space-y-1.5 pl-5">
            <li>會離開這個 App，到 Google 的登入頁（由 Supabase 轉接）。App 只會拿到你的 Google 名稱與 Email，用來建立帳號。</li>
            {account?.anonymous ? <li>你現在的匿名雲端身分會直接升級成這個 Google 帳號，已經備份的照片都還在。</li> : <li>會建立一個雲端帳號。照片不會自動上傳，備份仍要你另外同意。</li>}
            <li>不會取得 Gemini 或 ChatGPT 的額度，不會讀你的信件或檔案。</li>
            <li>可以隨時在這裡登出。</li>
          </ul>
        </Dialog>
      ) : null}
      {dialog === 'replace' ? (
        <Dialog
          title="改用這個 Google 帳號？"
          busy={busy}
          onClose={() => setDialog(null)}
          actions={[
            { label: busy ? '前往中…' : '改用並前往 Google', kind: 'danger', disabled: busy, onClick: () => void start(true) },
            { label: '取消', disabled: busy, onClick: () => setDialog(null) },
          ]}
        >
          <ul className="list-disc space-y-1.5 pl-5">
            <li>這支手機目前的匿名身分會被放掉。它在雲端的備份會留在雲端，但<strong>再也無法從任何裝置管理或刪除</strong>。</li>
            <li>之後使用的是這個 Google 帳號原本的雲端資料。</li>
            <li>手機裡的照片不會被動到。</li>
          </ul>
        </Dialog>
      ) : null}
    </section>
  );
}
