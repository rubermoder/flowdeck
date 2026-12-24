import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export interface MessageSummary {
  unreadCount: number;
  latest: { id: string; title: string; createdAt: string; unread: boolean } | null;
}

export interface WorkspaceSession {
  authenticated: boolean;
  passwordEnabled: boolean;
  account: { id: string; name: string } | null;
}

interface WorkspaceContextValue {
  status: WorkspaceSession | null;
  workbenchAllowed: boolean | null;
  workbenchUnavailable: boolean;
  refresh: () => Promise<void>;
  login: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  workbenchMessages: {
    summary: MessageSummary | null;
    refresh: () => void;
    acknowledge: (unreadCount: number) => void;
  };
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<WorkspaceSession | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [summary, setSummary] = useState<MessageSummary | null>(null);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!res.ok) throw Error('Session unavailable');
      const data = await res.json() as WorkspaceSession;
      setStatus(data);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }, []);

  const refreshMessages = useCallback(() => {
    void fetch('/api/workbench/messages/summary', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((data: MessageSummary | null) => {
        if (data && typeof data.unreadCount === 'number') setSummary(data);
      })
      .catch(() => {});
  }, []);

  const acknowledge = useCallback((unreadCount: number) => {
    setSummary(prev => (prev ? { ...prev, unreadCount } : { unreadCount, latest: null }));
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!status?.authenticated) return;
    refreshMessages();
    const poll = () => {
      if (!document.hidden) refreshMessages();
    };
    const timer = window.setInterval(poll, 30_000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [status?.authenticated, refreshMessages]);

  const login = useCallback(async (password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(data.error || '密码不正确。');
    await loadSession();
  }, [loadSession]);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSummary(null);
    await loadSession();
  }, [loadSession]);

  return (
    <WorkspaceContext.Provider
      value={{
        status,
        workbenchAllowed: status ? status.authenticated : null,
        workbenchUnavailable: unavailable,
        refresh: loadSession,
        login,
        logout,
        workbenchMessages: {
          summary,
          refresh: refreshMessages,
          acknowledge,
        },
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useAccount() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw Error('useAccount must be used within WorkspaceProvider');
  return ctx;
}
