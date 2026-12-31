import React, { useEffect, useState } from 'react';
import App from '../App';
import LoginScreen from './LoginScreen';
import { apiFetch } from '../utils/api';

const AuthGate: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/health')
      .then((response) => response.json())
      .then((data: { authRequired?: boolean; authenticated?: boolean }) => {
        if (cancelled) return;
        setNeedsLogin(Boolean(data.authRequired) && !data.authenticated);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-xs uppercase tracking-widest">
        Loading Canon Forge
      </div>
    );
  }

  if (needsLogin) {
    return <LoginScreen onSuccess={() => setNeedsLogin(false)} />;
  }

  return <App />;
};

export default AuthGate;
