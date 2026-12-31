import React from 'react';
import { AppTab, CharacterProfile, ReferenceImage, SetProfile } from '../types';
import {
  getCanonProgress,
  getNextCanonAction,
  type CanonNextAction,
} from '../utils/canonProgress';

export type { CanonNextAction, CanonProgress } from '../utils/canonProgress';

interface CanonChecklistProps {
  charProfile: CharacterProfile;
  setProfile: SetProfile;
  setRefs: ReferenceImage[];
  compRefs: ReferenceImage[];
  activeTab: AppTab;
  busy?: boolean;
  onGo: (tab: AppTab) => void;
  onNext: (action: CanonNextAction) => void;
}

export default function CanonChecklist({
  charProfile,
  setProfile,
  setRefs,
  compRefs,
  activeTab,
  busy = false,
  onGo,
  onNext,
}: CanonChecklistProps) {
  const progress = getCanonProgress(charProfile, setProfile, setRefs, compRefs);
  const next = getNextCanonAction(progress);

  const steps: Array<{ id: AppTab; label: string; done: boolean; later?: boolean }> = [
    { id: 'CharacterForge', label: 'Person', done: progress.hasCharacter },
    { id: 'CharacterForge', label: 'Face', done: progress.hasFace },
    { id: 'SetForge', label: 'Place', done: progress.hasSet },
    { id: 'SetForge', label: 'Coverage', done: progress.hasCoverage },
    { id: 'CompositorForge', label: 'Shot', done: progress.hasComposite },
    { id: 'SceneForge', label: 'Scene', done: false, later: true },
  ];

  return (
    <div className="max-w-7xl mx-auto w-full space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {steps.map((step, index) => (
          <React.Fragment key={`${step.label}-${index}`}>
            {index === 5 && (
              <span className="text-slate-700 text-[10px] px-1" aria-hidden>
                ·
              </span>
            )}
            <button
              onClick={() => onGo(step.id)}
              className={`text-[10px] uppercase tracking-widest px-2.5 py-1 rounded-full border transition-colors ${
                step.done
                  ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                  : step.later
                    ? activeTab === step.id
                      ? 'border-slate-600 text-slate-300'
                      : 'border-slate-800 text-slate-600 hover:text-slate-400'
                    : activeTab === step.id
                      ? 'border-indigo-500/50 text-indigo-200 bg-indigo-500/10'
                      : 'border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {step.done ? '✓ ' : ''}
              {step.label}
            </button>
          </React.Fragment>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-widest text-indigo-400">Next</p>
          <p className="text-sm text-slate-100 font-medium">{next.title}</p>
          <p className="text-xs text-slate-500 mt-0.5">{next.detail}</p>
        </div>
        <button
          type="button"
          disabled={busy && next.kind !== 'scene'}
          onClick={() => onNext(next)}
          className="shrink-0 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold px-4 py-2 rounded-lg"
        >
          {next.cta}
        </button>
      </div>
    </div>
  );
}
