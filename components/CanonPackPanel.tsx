import React, { useEffect, useMemo, useState } from 'react';
import { CharacterProfile, CompositeConfig, Keyframe, ReferenceImage, SetProfile } from '../types';
import { apiFetch } from '../utils/api';
import {
  assembleCanonPack,
  formatProviderPrompt,
  roleLabel,
} from '../services/canonPack.js';

interface CanonPackPanelProps {
  isOpen: boolean;
  onClose: () => void;
  character: CharacterProfile;
  setProfile: SetProfile;
  charRefs: ReferenceImage[];
  setRefs: ReferenceImage[];
  composites: ReferenceImage[];
  keyframes?: Keyframe[];
  compositeConfig?: CompositeConfig;
}

interface PackStill {
  role: string;
  url: string;
  sourceId?: string | null;
}

const CanonPackPanel: React.FC<CanonPackPanelProps> = ({
  isOpen,
  onClose,
  character,
  setProfile,
  charRefs,
  setRefs,
  composites,
  keyframes = [],
  compositeConfig,
}) => {
  const assembled = useMemo(
    () =>
      assembleCanonPack({
        character,
        setProfile,
        charRefs,
        setRefs,
        composites,
        keyframes,
        composite: compositeConfig
          ? { compositorSpec: compositeConfig, verdict: 'approved' }
          : composites.find((item) => item.verdict === 'approved'),
      }),
    [character, setProfile, charRefs, setRefs, composites, keyframes, compositeConfig]
  );

  const [selected, setSelected] = useState<PackStill[]>(assembled.stills);
  const [motionDirection, setMotionDirection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previewProvider, setPreviewProvider] = useState<'muse-video' | 'muse-image' | 'xai' | 'gemini' | 'venice'>(
    'muse-video'
  );

  useEffect(() => {
    if (!isOpen) return;
    setSelected(assembled.stills);
    setError('');
  }, [isOpen, assembled]);

  const pack = useMemo(
    () =>
      assembleCanonPack({
        character,
        setProfile,
        charRefs,
        setRefs,
        composites,
        keyframes,
        selected,
        motionDirection,
        composite: compositeConfig
          ? { compositorSpec: compositeConfig, verdict: 'approved' }
          : composites.find((item) => item.verdict === 'approved'),
      }),
    [character, setProfile, charRefs, setRefs, composites, keyframes, selected, motionDirection, compositeConfig]
  );

  const formatted = formatProviderPrompt(pack, previewProvider);

  if (!isOpen) return null;

  const toggleRole = (still: PackStill) => {
    setSelected((prev) => {
      const exists = prev.some((item) => item.role === still.role && item.url === still.url);
      if (exists) return prev.filter((item) => !(item.role === still.role && item.url === still.url));
      return [...prev, still];
    });
  };

  const move = (index: number, delta: number) => {
    setSelected((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const downloadPack = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch('/api/canon-pack/export', {
        method: 'POST',
        body: JSON.stringify({ pack }),
      });
      if (!response.ok) {
        setError('Could not export the Canon Pack.');
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `canon-pack-${character.name || 'character'}.zip`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not export the Canon Pack.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        <div className="p-6 border-b border-slate-800 flex justify-between items-center">
          <div>
            <h2 className="text-lg font-bold text-white">Canon Pack</h2>
            <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-1">
              Locked stills for Muse, xAI, Gemini, and Venice
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <i className="fas fa-times"></i>
          </button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">
          {error && <p className="text-xs text-amber-300">{error}</p>}
          {assembled.stills.length === 0 && (
            <p className="text-sm text-slate-400">Lock a canon face or set still before building a pack.</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {assembled.stills.map((still) => {
              const checked = selected.some((item) => item.role === still.role && item.url === still.url);
              const order = selected.findIndex((item) => item.role === still.role && item.url === still.url);
              return (
                <label
                  key={`${still.role}-${still.url.slice(0, 24)}`}
                  className="flex gap-3 items-center border border-slate-800 rounded-xl p-2 bg-slate-950/60"
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleRole(still)} />
                  <img src={still.url} alt={still.role} className="w-14 h-14 object-cover rounded-lg bg-slate-800" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-white font-bold truncate">{still.role}</p>
                    <p className="text-[10px] text-slate-500 truncate">{roleLabel(still.role)}</p>
                  </div>
                  {checked && (
                    <div className="flex flex-col gap-1">
                      <button type="button" className="text-[10px] text-slate-400" onClick={() => move(order, -1)}>
                        Up
                      </button>
                      <button type="button" className="text-[10px] text-slate-400" onClick={() => move(order, 1)}>
                        Down
                      </button>
                    </div>
                  )}
                </label>
              );
            })}
          </div>
          <div>
            <label className="text-[10px] text-slate-500 uppercase block mb-1">Motion / scene direction (optional)</label>
            <textarea
              value={motionDirection}
              onChange={(event) => setMotionDirection(event.target.value)}
              placeholder="e.g. slow push-in, she turns toward the window, rain on glass"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white h-20"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(['muse-video', 'muse-image', 'xai', 'gemini', 'venice'] as const).map((provider) => (
              <button
                key={provider}
                type="button"
                onClick={() => setPreviewProvider(provider)}
                className={`text-[10px] uppercase tracking-widest px-2 py-1 rounded-lg border ${
                  previewProvider === provider
                    ? 'border-indigo-400 text-indigo-300'
                    : 'border-slate-700 text-slate-400'
                }`}
              >
                {provider}
              </button>
            ))}
          </div>
          <pre className="text-[11px] text-slate-300 whitespace-pre-wrap bg-slate-950 border border-slate-800 rounded-xl p-3 max-h-48 overflow-y-auto">
            {formatted.prompt}
          </pre>
          <p className="text-[10px] text-slate-500">
            {formatted.images.length} reference still{formatted.images.length === 1 ? '' : 's'} for this provider.
          </p>
          <button
            type="button"
            disabled={busy || selected.length === 0}
            onClick={() => void downloadPack()}
            className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold px-4 py-2 rounded-lg"
          >
            {busy ? 'Exporting…' : 'Download Canon Pack zip'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CanonPackPanel;
export type { PackStill };
