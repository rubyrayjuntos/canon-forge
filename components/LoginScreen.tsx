import React, { useState } from 'react';
import { apiFetch } from '../utils/api';

interface LoginScreenProps {
  onSuccess: () => void;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ onSuccess }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch('/api/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError('That password did not match.');
        return;
      }
      onSuccess();
    } catch {
      setError('Could not reach the Canon Forge server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <form
        onSubmit={(event) => void submit(event)}
        className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <div>
          <h1 className="text-xl font-bold aesthetic-font">
            CANON<span className="text-indigo-500">FORGE</span>
          </h1>
          <p className="text-[10px] uppercase tracking-widest text-slate-500 mt-2">Sign in to continue</p>
        </div>
        <div>
          <label className="text-[10px] text-slate-500 uppercase tracking-widest block mb-1.5">Password</label>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:border-indigo-500 outline-none"
            autoFocus
          />
        </div>
        {error && <p className="text-xs text-amber-300">{error}</p>}
        <button
          type="submit"
          disabled={busy || !password}
          className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
};

export default LoginScreen;
