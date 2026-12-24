import { useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { AppearanceControl } from './Appearance';
import { useAccount } from './WorkspaceProvider';
import WorkbenchPage from './WorkbenchPage';
import { SiteToastHost } from './SiteToast';
import SiteTooltip from './SiteTooltip';

function UnlockScreen() {
  const { login } = useAccount();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await login(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="df-login-wrap">
      <form className="df-login-card" onSubmit={submit}>
        <div className="df-login-head">
          <img src="/favicon.svg" alt="" />
          <div>
            <h1>FlowDeck</h1>
            <p>输入访问密码以进入工作台</p>
          </div>
        </div>
        <input
          type="password"
          autoFocus
          placeholder="访问密码"
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
        {error && <p className="df-login-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy || !password.trim()}>
          {busy ? '正在验证…' : '进入工作台'}
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const { status, logout } = useAccount();

  if (status && !status.authenticated && status.passwordEnabled) {
    return <UnlockScreen />;
  }

  return (
    <div id="site-content">
      <header className="site-header" data-compact-nav="true">
        <div className="header-inner">
          <a className="df-brand" href="/" onClick={e => e.preventDefault()}>
            <img src="/favicon.svg" alt="" />
            <span>FlowDeck</span>
          </a>
          <div className="header-actions">
            <AppearanceControl />
            {status?.passwordEnabled && (
              <button type="button" className="df-icon-btn" aria-label="锁定并退出" title="锁定并退出" onClick={() => void logout()}>
                <LogOut size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>
      <WorkbenchPage />
      <SiteToastHost />
      <SiteTooltip nativeFrame={null} />
    </div>
  );
}
