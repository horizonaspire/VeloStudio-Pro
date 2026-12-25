import React, { useMemo, useState } from 'react';
import {
  GripVertical,
  Play,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  TRANSITION_OPTIONS,
  type TransitionCategory,
  type TransitionOptionMeta,
} from '../data/hudCatalog';
import type { StudioProject, TransitionType } from '../types/studio';

interface TransitionsBrowserProps {
  project: StudioProject;
  selectedCutClipId: string | null;
  onApplyTransition: (
    clipId: string,
    transition: TransitionType,
    defaultDurationSec?: number
  ) => void;
  onApplyTransitionToAll: (
    transition: TransitionType,
    defaultDurationSec?: number
  ) => void;
  onSelectTransitionCut: (clipId: string) => void;
  onPreviewTransitionCut: (clipId: string) => void;
  onTransitionDragChange: (transition: TransitionType | null) => void;
}

const CATEGORY_TABS: Array<{ id: 'All' | TransitionCategory; label: string }> = [
  { id: 'All', label: 'All (20)' },
  { id: 'Motion & Speed', label: 'Motion' },
  { id: 'Light & Cinema', label: 'Light' },
  { id: 'Broadcast Wipes', label: 'Wipes' },
];

function TransitionThumbSchematic({ tr }: { tr: TransitionOptionMeta }) {
  const c = tr.badgeColor;
  return (
    <div className="relative h-9 w-12 shrink-0 overflow-hidden rounded border border-white/12 bg-[#0F1116]">
      {/* Outgoing A half */}
      <div className="absolute inset-y-0 left-0 w-1/2 bg-[#253650]" />
      {/* Incoming B half */}
      <div className="absolute inset-y-0 right-0 w-1/2 bg-[#1D4E4A]" />

      {/* Effect-specific visual cue */}
      {(tr.id === 'whip-pan-left' || tr.id === 'whip-pan-right') && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <rect x="14" y="0" width="20" height="36" fill={c} fillOpacity="0.28" />
          <line x1="8" y1="12" x2="40" y2="12" stroke={c} strokeWidth="2" strokeLinecap="round" />
          <line x1="12" y1="18" x2="36" y2="18" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="8" y1="24" x2="40" y2="24" stroke={c} strokeWidth="2" strokeLinecap="round" />
          <path
            d={tr.id === 'whip-pan-left' ? 'M17 13 L11 18 L17 23' : 'M31 13 L37 18 L31 23'}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {(tr.id === 'speed-zoom-in' || tr.id === 'speed-zoom-out' || tr.id === 'zoom-dissolve') && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <circle cx="24" cy="18" r="11" fill="none" stroke={c} strokeWidth="1.8" strokeDasharray="3 2" />
          <circle cx="24" cy="18" r="5" fill={c} fillOpacity="0.35" stroke="#FFFFFF" strokeWidth="1.4" />
          <path d="M6 6 L13 11 M42 6 L35 11 M6 30 L13 25 M42 30 L35 25" stroke={c} strokeWidth="1.4" />
        </svg>
      )}

      {tr.id === 'spin-whirl' && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <path
            d="M15 18 A9 9 0 1 1 24 27"
            fill="none"
            stroke={c}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <polygon points="24,23 24,31 18,27" fill="#FFFFFF" />
        </svg>
      )}

      {tr.id === 'directional-push-up' && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <rect x="0" y="18" width="48" height="18" fill={c} fillOpacity="0.28" />
          <path d="M24 28 L24 9 M17 15 L24 8 L31 15" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}

      {(tr.id === 'film-burn' || tr.id === 'sun-flare') && (
        <div
          className="absolute inset-0"
          style={{
            background:
              tr.id === 'film-burn'
                ? 'radial-gradient(circle at 60% 45%, rgba(254,240,138,0.95), rgba(249,115,22,0.75) 45%, transparent 78%)'
                : 'linear-gradient(180deg, transparent 22%, rgba(254,240,138,0.9) 50%, transparent 78%)',
          }}
        />
      )}

      {(tr.id === 'flash-shutter' || tr.id === 'dip-white' || tr.id === 'luma-fade') && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, transparent 15%, rgba(255,255,255,0.9) 50%, transparent 85%)',
          }}
        />
      )}

      {tr.id === 'dip-black' && (
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(90deg, transparent 12%, #000000 50%, transparent 88%)',
          }}
        />
      )}

      {tr.id === 'crossfade' && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <polygon points="0,0 48,36 0,36" fill="#253650" fillOpacity="0.7" />
          <line x1="0" y1="36" x2="48" y2="0" stroke={c} strokeWidth="2" />
          <line x1="0" y1="0" x2="48" y2="36" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.7" />
        </svg>
      )}

      {tr.id === 'diagonal-slash' && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <polygon points="30,0 48,0 48,36 18,36" fill={c} fillOpacity="0.45" />
          <line x1="30" y1="0" x2="18" y2="36" stroke="#FFFFFF" strokeWidth="2.2" />
        </svg>
      )}

      {tr.id === 'split-doors' && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <rect x="14" y="0" width="20" height="36" fill={c} fillOpacity="0.35" />
          <line x1="14" y1="0" x2="14" y2="36" stroke="#FFFFFF" strokeWidth="1.5" />
          <line x1="34" y1="0" x2="34" y2="36" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      )}

      {tr.id === 'iris-circle' && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <circle cx="24" cy="18" r="10" fill={c} fillOpacity="0.45" stroke="#FFFFFF" strokeWidth="1.6" />
        </svg>
      )}

      {(tr.id === 'wipe-left' || tr.id === 'slide-left' || tr.id === 'slide-right') && (
        <svg viewBox="0 0 48 36" className="absolute inset-0 h-full w-full">
          <rect x="24" y="0" width="24" height="36" fill={c} fillOpacity="0.3" />
          <line x1="24" y1="0" x2="24" y2="36" stroke="#FFFFFF" strokeWidth="2" />
          <path
            d={tr.id === 'slide-right' ? 'M19 13 L25 18 L19 23' : 'M29 13 L23 18 L29 23'}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.8"
          />
        </svg>
      )}
    </div>
  );
}

export const TransitionsBrowser: React.FC<TransitionsBrowserProps> = ({
  project,
  selectedCutClipId,
  onApplyTransition,
  onApplyTransitionToAll,
  onSelectTransitionCut,
  onPreviewTransitionCut,
  onTransitionDragChange,
}) => {
  const [category, setCategory] = useState<'All' | TransitionCategory>('All');
  const [query, setQuery] = useState('');

  // Cut points exist between clip[i] and clip[i+1]
  const cutPairs = useMemo(() => {
    const list: Array<{
      index: number;
      clipId: string;
      fromName: string;
      toName: string;
      transition: TransitionType;
      durationSec: number;
    }> = [];
    for (let i = 0; i < project.clips.length - 1; i++) {
      const cur = project.clips[i];
      const next = project.clips[i + 1];
      list.push({
        index: i,
        clipId: cur.id,
        fromName: cur.name,
        toName: next.name,
        transition: cur.transitionOut,
        durationSec: cur.transitionDurationSec,
      });
    }
    return list;
  }, [project.clips]);

  const targetCutClipId =
    selectedCutClipId && cutPairs.some((c) => c.clipId === selectedCutClipId)
      ? selectedCutClipId
      : cutPairs[0]?.clipId ?? null;

  const activeCut = cutPairs.find((c) => c.clipId === targetCutClipId) ?? null;

  const filteredTransitions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TRANSITION_OPTIONS.filter((tr) => {
      if (tr.id === 'cut') return false;
      if (category !== 'All' && tr.category !== category) return false;
      if (q) {
        return (
          tr.label.toLowerCase().includes(q) ||
          tr.description.toLowerCase().includes(q) ||
          tr.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [category, query]);

  return (
    <div className="flex h-full flex-col">
      {/* Header + Search + Category Tabs */}
      <div className="border-b border-white/[0.08] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <Wand2 className="h-3.5 w-3.5 text-[#3892F3]" />
            Cycling Transitions
          </div>
          <span className="font-mono-tabular text-[10px] text-slate-400">
            Drag to Timeline Cut
          </span>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search whip pan, flare, burn..."
            className="w-full rounded border border-white/10 bg-[#121418] py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2680EB] focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="grid grid-cols-4 gap-1 rounded bg-[#111317] p-0.5 border border-white/[0.07]">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setCategory(tab.id)}
              className={`rounded py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                category === tab.id
                  ? 'bg-[#2680EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {/* Sequence Cut Points Selector */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300">
              Timeline Cuts ({cutPairs.length})
            </span>
            {activeCut && activeCut.transition !== 'cut' && (
              <button
                onClick={() => onApplyTransition(activeCut.clipId, 'cut', 0)}
                className="text-[10px] font-medium text-slate-400 hover:text-rose-300"
              >
                Clear Cut
              </button>
            )}
          </div>

          {cutPairs.length === 0 ? (
            <div className="rounded border border-dashed border-white/12 bg-[#14171D] p-2.5 text-[11px] text-slate-400">
              Add a 2nd clip or split a clip with the Razor Tool (C) to apply transitions between clips.
            </div>
          ) : (
            <div className="space-y-1">
              {cutPairs.map((cut) => {
                const isSelected = cut.clipId === targetCutClipId;
                const meta =
                  TRANSITION_OPTIONS.find((t) => t.id === cut.transition) ??
                  TRANSITION_OPTIONS[0];
                return (
                  <div
                    key={cut.clipId}
                    className={`flex items-center justify-between gap-1.5 rounded border px-2 py-1.5 transition-colors ${
                      isSelected
                        ? 'border-[#2680EB] bg-[#2680EB]/15'
                        : 'border-white/[0.07] bg-[#14171D] hover:border-white/20'
                    }`}
                  >
                    <button
                      onClick={() => onSelectTransitionCut(cut.clipId)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
                        <span className="text-[#3892F3]">Cut {cut.index + 1}</span>
                        <span className="truncate text-[10px] font-normal text-slate-400">
                          {cut.fromName.replace(/\.[^.]+$/, '')} → {cut.toName.replace(/\.[^.]+$/, '')}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono-tabular text-[10px]">
                        <span style={{ color: meta.badgeColor }}>{meta.label}</span>
                        {cut.transition !== 'cut' && (
                          <span className="text-slate-500">· {cut.durationSec.toFixed(2)}s</span>
                        )}
                      </div>
                    </button>
                    <button
                      onClick={() => onPreviewTransitionCut(cut.clipId)}
                      title="Jump to cut & preview transition live"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/10 bg-[#1B1F27] text-slate-200 hover:border-[#2680EB] hover:bg-[#2680EB] hover:text-white transition-colors"
                    >
                      <Play className="h-3 w-3 fill-current" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="border-t border-white/[0.07]" />

        {/* Draggable Cycling Transition Cards */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1 font-semibold text-slate-300">
              <Sparkles className="h-3 w-3 text-[#F59E0B]" />
              Drag onto any Cut Point
            </span>
            <span className="font-mono-tabular text-[10px]">{filteredTransitions.length} items</span>
          </div>

          <div className="space-y-1.5">
            {filteredTransitions.map((tr) => {
              const isActiveOnCut = activeCut?.transition === tr.id;
              return (
                <div
                  key={tr.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/x-velostudio-transition', tr.id);
                    e.dataTransfer.setData('text/plain', `transition:${tr.id}`);
                    onTransitionDragChange(tr.id);
                  }}
                  onDragEnd={() => onTransitionDragChange(null)}
                  className={`group flex items-center gap-2 rounded-md border p-2 cursor-grab active:cursor-grabbing transition-colors ${
                    isActiveOnCut
                      ? 'border-[#2680EB] bg-[#2680EB]/15'
                      : 'border-white/[0.08] bg-[#14171D] hover:border-white/25 hover:bg-[#1A1E26]'
                  }`}
                >
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-600 group-hover:text-slate-300" />
                  <TransitionThumbSchematic tr={tr} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-semibold text-slate-100">
                        {tr.label}
                      </span>
                      <span className="font-mono-tabular text-[9px] text-slate-500 shrink-0">
                        {tr.defaultDurationSec.toFixed(2)}s
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                      {tr.description}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        disabled={!targetCutClipId}
                        onClick={() => {
                          if (!targetCutClipId) return;
                          onApplyTransition(targetCutClipId, tr.id, tr.defaultDurationSec);
                          onPreviewTransitionCut(targetCutClipId);
                        }}
                        className="rounded bg-[#2680EB]/20 border border-[#2680EB]/45 px-2 py-0.5 text-[10px] font-semibold text-[#93C5FD] hover:bg-[#2680EB] hover:text-white disabled:opacity-35 transition-colors"
                      >
                        Apply &amp; Preview
                      </button>
                      {cutPairs.length > 1 && (
                        <button
                          onClick={() => onApplyTransitionToAll(tr.id, tr.defaultDurationSec)}
                          className="rounded border border-white/10 bg-[#1B1F27] px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:border-white/30 hover:text-white transition-colors"
                          title="Apply this transition to every cut on Track V1"
                        >
                          All Cuts
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
