import React, { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

export type KeyStatus = 'unset' | 'env' | 'app';

export interface ProviderKeyStatus {
  status: KeyStatus;
  last4: string | null;
  region?: string;
  hasSessionToken?: boolean;
}

export interface KeyStatuses {
  xai: ProviderKeyStatus;
  gemini: ProviderKeyStatus;
  venice: ProviderKeyStatus;
  meta: ProviderKeyStatus;
  aws: ProviderKeyStatus;
}

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

const STATUS_LABEL: Record<KeyStatus, string> = {
  unset: 'not set',
  env: 'set from .env',
  app: 'set in app',
};

const SettingsPanel: React.FC<SettingsPanelProps> = ({ isOpen, onClose, onChanged }) => {
  const [statuses, setStatuses] = useState<KeyStatuses | null>(null);
  const [drafts, setDrafts] = useState({ xai: '', gemini: '', venice: '', meta: '' });
  const [awsDraft, setAwsDraft] = useState({
    accessKeyId: '',
    secretAccessKey: '',
    sessionToken: '',
    region: 'us-east-1',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const response = await apiFetch('/api/settings/keys');
    if (!response.ok) {
      setError('Could not load key status.');
      return;
    }
    const data = (await response.json()) as { providers: KeyStatuses };
    setStatuses(data.providers);
  };

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    void load();
  }, [isOpen]);

  if (!isOpen) return null;

  const saveProvider = async (provider: 'xai' | 'gemini' | 'venice' | 'meta') => {
    const key = drafts[provider].trim();
    if (!key) return;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/settings/keys/${provider}`, {
        method: 'PUT',
        body: JSON.stringify({ key }),
      });
      if (!response.ok) {
        setError('Could not save that key.');
        return;
      }
      setDrafts((prev) => ({ ...prev, [provider]: '' }));
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const saveAws = async () => {
    if (!awsDraft.accessKeyId.trim() || !awsDraft.secretAccessKey.trim()) return;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch('/api/settings/keys/aws', {
        method: 'PUT',
        body: JSON.stringify({
          accessKeyId: awsDraft.accessKeyId.trim(),
          secretAccessKey: awsDraft.secretAccessKey.trim(),
          sessionToken: awsDraft.sessionToken.trim() || undefined,
          region: awsDraft.region.trim() || 'us-east-1',
        }),
      });
      if (!response.ok) {
        setError('Could not save AWS credentials.');
        return;
      }
      setAwsDraft({ accessKeyId: '', secretAccessKey: '', sessionToken: '', region: awsDraft.region || 'us-east-1' });
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const removeProvider = async (provider: 'xai' | 'gemini' | 'venice' | 'meta' | 'aws') => {
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/settings/keys/${provider}`, { method: 'DELETE' });
      if (!response.ok) {
        setError('Could not remove that key.');
        return;
      }
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const renderSimple = (provider: 'xai' | 'gemini' | 'venice' | 'meta', label: string) => {
    const status = statuses?.[provider];
    return (
      <div className="border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white">{label}</h3>
          <span className="text-[10px] uppercase tracking-widest text-slate-400">
            {status ? STATUS_LABEL[status.status] : '…'}
            {status?.last4 ? ` · …${status.last4}` : ''}
          </span>
        </div>
        <input
          type="password"
          value={drafts[provider]}
          onChange={(event) => setDrafts((prev) => ({ ...prev, [provider]: event.target.value }))}
          placeholder={status?.status === 'unset' ? 'Paste API key' : 'Paste a replacement key'}
          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-indigo-500 outline-none"
        />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || !drafts[provider].trim()}
            onClick={() => void saveProvider(provider)}
            className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
          >
            {status?.status === 'app' ? 'Replace' : 'Save'}
          </button>
          <button
            type="button"
            disabled={busy || status?.status !== 'app'}
            onClick={() => void removeProvider(provider)}
            className="bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold px-3 py-1.5 rounded-lg"
          >
            Remove
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        <div className="p-6 border-b border-slate-800 flex justify-between items-center">
          <div>
            <h2 className="text-lg font-bold text-white">Settings</h2>
            <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-1">
              Keys stay on the server and are never shown again
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <i className="fas fa-times"></i>
          </button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">
          {error && <p className="text-xs text-amber-300">{error}</p>}
          {renderSimple('xai', 'xAI')}
          {renderSimple('gemini', 'Gemini')}
          {renderSimple('venice', 'Venice')}
          {renderSimple('meta', 'Meta / Muse')}
          <div className="border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-white">AWS Bedrock</h3>
              <span className="text-[10px] uppercase tracking-widest text-slate-400">
                {statuses ? STATUS_LABEL[statuses.aws.status] : '…'}
                {statuses?.aws.last4 ? ` · …${statuses.aws.last4}` : ''}
              </span>
            </div>
            <input
              type="text"
              value={awsDraft.accessKeyId}
              onChange={(event) => setAwsDraft((prev) => ({ ...prev, accessKeyId: event.target.value }))}
              placeholder="Access key ID"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-orange-500 outline-none"
            />
            <input
              type="password"
              value={awsDraft.secretAccessKey}
              onChange={(event) => setAwsDraft((prev) => ({ ...prev, secretAccessKey: event.target.value }))}
              placeholder="Secret access key"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-orange-500 outline-none"
            />
            <input
              type="text"
              value={awsDraft.region}
              onChange={(event) => setAwsDraft((prev) => ({ ...prev, region: event.target.value }))}
              placeholder="Region"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-orange-500 outline-none"
            />
            <textarea
              value={awsDraft.sessionToken}
              onChange={(event) => setAwsDraft((prev) => ({ ...prev, sessionToken: event.target.value }))}
              placeholder="Session token (optional)"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-[10px] text-white font-mono h-16 resize-none focus:border-orange-500 outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || !awsDraft.accessKeyId.trim() || !awsDraft.secretAccessKey.trim()}
                onClick={() => void saveAws()}
                className="bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
              >
                {statuses?.aws.status === 'app' ? 'Replace' : 'Save'}
              </button>
              <button
                type="button"
                disabled={busy || statuses?.aws.status !== 'app'}
                onClick={() => void removeProvider('aws')}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold px-3 py-1.5 rounded-lg"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPanel;
