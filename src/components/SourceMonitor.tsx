import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  CornerDownRight,
  Film,
  Loader2,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type { MediaBinItem } from '../types/studio';

interface SourceMonitorProps {
  items: MediaBinItem[];
  activeItemId: string | null;
  onSelectItem: (id: string) => void;
  onUpdateItem: (id: string, patch: Partial<MediaBinItem>) => void;
  onImportFilesToBin: (files: FileList | File[]) => void;
  onAddToTimeline: (item: MediaBinItem, mode: 'append' | 'insert-at-playhead') => void;
  onTranscodeBinItem: (id: string) => void;
  onClose?: () => void;
  compact?: boolean;
}

function fmtSmpte(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe % 1) * 30);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(frames).padStart(2, '0')}`;
}

export const SourceMonitor: React.FC<SourceMonitorProps> = ({
  items,
  activeItemId,
  onSelectItem,
  onUpdateItem,
  onImportFilesToBin,
  onAddToTimeline,
  onTranscodeBinItem,
  onClose,
  compact = false,
}) => {
  const activeItem =
    items.find((it) => it.id === activeItemId) ?? items[0] ?? null;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentSec, setCurrentSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 2>(1);
  const [loopInOut, setLoopInOut] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const duration = Math.max(0.5, activeItem?.durationSec ?? 1);
  const inSec = Math.max(0, Math.min(duration - 0.1, activeItem?.inSec ?? 0));
  const outSec = Math.max(inSec + 0.1, Math.min(duration, activeItem?.outSec ?? duration));
  const selectionDur = Math.max(0.1, outSec - inSec);

  // Reset playhead when switching active source clip
  useEffect(() => {
    setIsPlaying(false);
    const startAt = activeItem?.inSec ?? 0;
    setCurrentSec(startAt);
    const vid = videoRef.current;
    if (vid) {
      vid.pause();
      if (Number.isFinite(startAt)) {
        try {
          vid.currentTime = startAt;
        } catch {
          // ignore before metadata
        }
      }
    }
  }, [activeItem?.id, activeItem?.videoUrl]);

  // Sync playback rate & mute on real video element
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
    vid.muted = isMuted;
  }, [playbackRate, isMuted, activeItem?.id]);

  // Playhead driver for Demo clips (image-based) AND loop-in-out enforcement for Video clips
  useEffect(() => {
    if (!isPlaying || !activeItem) return;

    if (activeItem.sourceType === 'file' && activeItem.videoUrl && videoRef.current) {
      const vid = videoRef.current;
      vid.play().catch(() => setIsPlaying(false));
      let raf = 0;
      const tick = () => {
        if (!vid.paused) {
          const t = vid.currentTime;
          if (loopInOut && t >= outSec - 0.03) {
            vid.currentTime = inSec;
            setCurrentSec(inSec);
          } else if (t >= duration - 0.03) {
            if (loopInOut) {
              vid.currentTime = inSec;
              setCurrentSec(inSec);
            } else {
              vid.pause();
              setIsPlaying(false);
              setCurrentSec(duration);
              return;
            }
          } else {
            setCurrentSec(t);
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(raf);
        vid.pause();
      };
    }

    // Demo image clip smooth scrub playback
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000) * playbackRate;
      last = now;
      setCurrentSec((prev) => {
        const next = prev + dt;
        const limit = loopInOut ? outSec : duration;
        if (next >= limit) {
          if (loopInOut) return inSec;
          setIsPlaying(false);
          return limit;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, activeItem, loopInOut, inSec, outSec, duration, playbackRate]);

  const seekTo = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(duration, sec));
      setCurrentSec(clamped);
      const vid = videoRef.current;
      if (vid && activeItem?.sourceType === 'file' && activeItem.videoUrl) {
        try {
          vid.currentTime = clamped;
        } catch {
          // ignore
        }
      }
    },
    [duration, activeItem]
  );

  const handleTogglePlay = () => {
    if (!activeItem) return;
    if (!isPlaying) {
      if (loopInOut && (currentSec < inSec || currentSec >= outSec - 0.05)) {
        seekTo(inSec);
      } else if (currentSec >= duration - 0.05) {
        seekTo(0);
      }
    }
    setIsPlaying((p) => !p);
  };

  const handleMarkIn = () => {
    if (!activeItem) return;
    const nextIn = Math.max(0, Math.min(duration - 0.2, currentSec));
    const nextOut = Math.max(nextIn + 0.2, outSec);
    onUpdateItem(activeItem.id, {
      inSec: Number(nextIn.toFixed(2)),
      outSec: Number(nextOut.toFixed(2)),
    });
  };

  const handleMarkOut = () => {
    if (!activeItem) return;
    const nextOut = Math.max(0.2, Math.min(duration, currentSec));
    const nextIn = Math.min(inSec, nextOut - 0.2);
    onUpdateItem(activeItem.id, {
      inSec: Number(Math.max(0, nextIn).toFixed(2)),
      outSec: Number(nextOut.toFixed(2)),
    });
  };

  const handleClearInOut = () => {
    if (!activeItem) return;
    onUpdateItem(activeItem.id, { inSec: 0, outSec: duration });
  };

  // Interactive scrub & drag for Playhead, In handle, and Out handle
  const startScrubDrag = (
    e: React.MouseEvent,
    mode: 'playhead' | 'in' | 'out'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const track = scrubTrackRef.current;
    if (!track || !activeItem) return;
    if (mode === 'playhead') setIsPlaying(false);

    const applyClientX = (clientX: number) => {
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const sec = ratio * duration;
      if (mode === 'playhead') {
        seekTo(sec);
      } else if (mode === 'in') {
        const nextIn = Math.max(0, Math.min(outSec - 0.25, sec));
        onUpdateItem(activeItem.id, { inSec: Number(nextIn.toFixed(2)) });
        seekTo(nextIn);
      } else {
        const nextOut = Math.min(duration, Math.max(inSec + 0.25, sec));
        onUpdateItem(activeItem.id, { outSec: Number(nextOut.toFixed(2)) });
        seekTo(nextOut);
      }
    };

    applyClientX(e.clientX);

    const onMove = (ev: MouseEvent) => applyClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const playheadPct = (currentSec / duration) * 100;
  const inPct = (inSec / duration) * 100;
  const outPct = (outSec / duration) * 100;

  return (
    <section
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(true);
        }
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files?.length) {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
          onImportFilesToBin(e.dataTransfer.files);
        }
      }}
      className="relative flex min-w-0 flex-1 flex-col border-r border-white/[0.08] bg-[#0D1015] select-none"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFilesToBin(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Source Monitor Header */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#14171D] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex items-center gap-1.5 rounded bg-[#2680EB]/20 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold tracking-wide text-[#78B7FF]">
            <Film className="h-3 w-3" />
            SOURCE MONITOR
          </span>
          {activeItem && (
            <span className="truncate text-xs font-medium text-slate-200" title={activeItem.name}>
              {activeItem.name}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 rounded border border-white/10 bg-[#1E222B] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-[#2680EB] hover:text-white transition-colors whitespace-nowrap"
            title="Load local video clips into the Source Monitor to preview before adding to timeline"
          >
            <Upload className="h-3 w-3 text-[#38BDF8]" />
            {compact ? 'Load Clip' : 'Load Clip to Preview'}
          </button>
          {activeItem?.sourceType === 'file' && (
            <button
              disabled={activeItem.transcoding}
              onClick={() => onTranscodeBinItem(activeItem.id)}
              className="flex items-center gap-1 rounded border border-sky-500/35 bg-sky-500/10 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
              title="Convert this clip to universal H.264 MP4 if preview won't play"
            >
              {activeItem.transcoding ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Wrench className="h-3 w-3" />
              )}
              {activeItem.transcoding ? 'Converting...' : 'Fix Format'}
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              title="Close Source Monitor"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Clip Switcher Strip */}
      {items.length > 0 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#111419] px-3 py-1.5">
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Bin ({items.length})
          </span>
          {items.map((it) => {
            const isSel = activeItem?.id === it.id;
            return (
              <button
                key={it.id}
                onClick={() => onSelectItem(it.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] transition-colors ${
                  isSel
                    ? 'border-[#2680EB] bg-[#2680EB]/20 font-semibold text-white'
                    : 'border-white/[0.08] bg-[#181C24] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <span className="max-w-[130px] truncate">{it.name}</span>
                <span className="font-mono-tabular text-[9px] text-slate-400">
                  {it.durationSec.toFixed(1)}s
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Video Viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3">
        {!activeItem ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <Film className="h-10 w-10 text-slate-600" />
            <div className="text-xs font-medium text-slate-300">
              Drop video clips here or click Load Clip to scrub &amp; trim before adding to timeline
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="rounded-md bg-[#2680EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D6FD1]"
            >
              Browse Video Clips
            </button>
          </div>
        ) : activeItem.transcoding ? (
          <div className="flex flex-col items-center gap-2.5 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#38BDF8]" />
            <div className="text-xs font-semibold text-slate-200">
              Converting &ldquo;{activeItem.name}&rdquo; to smooth H.264 MP4...
            </div>
            <div className="text-[11px] text-slate-500">
              Source Monitor will load automatically once ready.
            </div>
          </div>
        ) : activeItem.sourceType === 'file' && activeItem.videoUrl ? (
          <video
            key={`${activeItem.id}-${activeItem.videoUrl}`}
            ref={videoRef}
            src={activeItem.videoUrl}
            playsInline
            preload="auto"
            onClick={handleTogglePlay}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (Number.isFinite(v.duration) && v.duration > 0.5) {
                const dur = Number(v.duration.toFixed(2));
                if (Math.abs(dur - activeItem.durationSec) > 0.4) {
                  onUpdateItem(activeItem.id, {
                    durationSec: dur,
                    outSec: activeItem.outSec === activeItem.durationSec ? dur : Math.min(activeItem.outSec, dur),
                  });
                }
              }
            }}
            className="max-h-full max-w-full cursor-pointer rounded border border-white/10 bg-black shadow-2xl"
          />
        ) : (
          <div
            onClick={handleTogglePlay}
            className="relative flex aspect-video max-h-full max-w-full cursor-pointer items-center justify-center overflow-hidden rounded border border-white/10 bg-black shadow-2xl"
          >
            {activeItem.demoImageUrl ? (
              <img
                src={activeItem.demoImageUrl}
                alt={activeItem.name}
                className="h-full w-full object-cover transition-transform duration-100"
                style={{
                  transform: `scale(${(1 + (currentSec / duration) * 0.08).toFixed(4)})`,
                }}
              />
            ) : (
              <div className="text-xs text-slate-400">{activeItem.name}</div>
            )}
            <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/70 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-slate-200">
              DEMO SOURCE · {fmtSmpte(currentSec)}
            </div>
          </div>
        )}

        {/* Drag-and-drop indicator */}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-lg border-2 border-dashed border-[#38BDF8] bg-[#0B0D10]/85">
            <div className="text-xs font-semibold text-[#7DD3FC]">
              Drop video clip here to preview in Source Monitor
            </div>
          </div>
        )}
      </div>

      {/* Premiere-Style Interactive Scrubber + In/Out Brackets */}
      {activeItem && (
        <div className="shrink-0 space-y-2 border-t border-white/[0.08] bg-[#14171D] px-3 py-2">
          {/* Timecodes Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[10px]">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#38BDF8]">{fmtSmpte(currentSec)}</span>
              <span className="text-slate-600">/</span>
              <span className="text-slate-400">{fmtSmpte(duration)}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span>
                IN <strong className="text-sky-300">{fmtSmpte(inSec)}</strong>
              </span>
              <span>
                OUT <strong className="text-amber-300">{fmtSmpte(outSec)}</strong>
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-emerald-300 font-semibold">
                Span {selectionDur.toFixed(1)}s
              </span>
            </div>
          </div>

          {/* Scrub Bar */}
          <div
            ref={scrubTrackRef}
            onMouseDown={(e) => startScrubDrag(e, 'playhead')}
            className="relative h-6 cursor-ew-resize rounded bg-[#0C0E13] border border-white/[0.08]"
          >
            {/* Subtle tick marks */}
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => (
              <div
                key={pct}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/[0.06]"
                style={{ left: `${pct}%` }}
              />
            ))}

            {/* Marked In -> Out Selection Range */}
            <div
              className="pointer-events-none absolute top-0.5 bottom-0.5 rounded-[2px] bg-[#2680EB]/35 border-y border-[#3892F3]/75"
              style={{
                left: `${inPct}%`,
                width: `${Math.max(1, outPct - inPct)}%`,
              }}
            />

            {/* Draggable In Bracket Handle */}
            <div
              onMouseDown={(e) => startScrubDrag(e, 'in')}
              title={`Drag In Point (${fmtSmpte(inSec)})`}
              style={{ left: `${inPct}%` }}
              className="absolute top-0 bottom-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize rounded-l bg-[#38BDF8] hover:bg-white transition-colors"
            />

            {/* Draggable Out Bracket Handle */}
            <div
              onMouseDown={(e) => startScrubDrag(e, 'out')}
              title={`Drag Out Point (${fmtSmpte(outSec)})`}
              style={{ left: `${outPct}%` }}
              className="absolute top-0 bottom-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize rounded-r bg-[#F59E0B] hover:bg-white transition-colors"
            />

            {/* Source Playhead Needle */}
            <div
              className="pointer-events-none absolute -top-0.5 -bottom-0.5 z-20 w-[2px] -translate-x-1/2 bg-white shadow"
              style={{ left: `${playheadPct}%` }}
            >
              <div className="mx-auto -mt-1 h-2.5 w-2.5 -translate-x-[4px] rounded-t-[2px] bg-[#38BDF8]" />
            </div>
          </div>

          {/* Transport + Mark In/Out + Add to Timeline Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Mark In / Out Controls */}
            <div className="flex items-center gap-1">
              <button
                onClick={handleMarkIn}
                title="Mark In Point at current frame"
                className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 font-mono-tabular text-[10px] font-bold text-sky-200 hover:bg-sky-500 hover:text-white transition-colors"
              >
                &#123; Mark In
              </button>
              <button
                onClick={handleMarkOut}
                title="Mark Out Point at current frame"
                className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-mono-tabular text-[10px] font-bold text-amber-200 hover:bg-amber-500 hover:text-white transition-colors"
              >
                Mark Out &#125;
              </button>
              {(inSec > 0.05 || outSec < duration - 0.05) && (
                <button
                  onClick={handleClearInOut}
                  title="Clear In/Out range (full clip)"
                  className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Playback Transport */}
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => seekTo(inSec)}
                title="Jump to In Point"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <ChevronFirst className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  seekTo(currentSec - 1 / 30);
                }}
                title="Step Back 1 Frame"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleTogglePlay}
                title="Play / Pause Source Clip"
                className="mx-1 flex h-7 w-7 items-center justify-center rounded-md bg-[#2680EB] text-white hover:bg-[#1D6FD1] transition-colors"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  seekTo(currentSec + 1 / 30);
                }}
                title="Step Forward 1 Frame"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => seekTo(outSec)}
                title="Jump to Out Point"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <ChevronLast className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setLoopInOut((l) => !l)}
                title="Loop In to Out selection"
                className={`ml-1 rounded p-1 transition-colors ${
                  loopInOut ? 'bg-[#2680EB]/25 text-[#38BDF8]' : 'text-slate-500 hover:text-white'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() =>
                  setPlaybackRate((r) => (r === 1 ? 2 : r === 2 ? 0.5 : 1))
                }
                title="Preview Speed"
                className="rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-slate-300 hover:bg-white/10"
              >
                {playbackRate}x
              </button>
              <button
                onClick={() => setIsMuted((m) => !m)}
                title={isMuted ? 'Unmute Source Audio' : 'Mute Source Audio'}
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                {isMuted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            </div>

            {/* Insert / Append to Timeline Actions */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onAddToTimeline(activeItem, 'insert-at-playhead')}
                disabled={activeItem.transcoding}
                title="Insert marked In→Out clip into Track V1 at the current timeline playhead"
                className="flex items-center gap-1 rounded border border-white/15 bg-[#20242B] px-2.5 py-1 text-[11px] font-semibold text-slate-100 hover:border-[#2680EB] hover:bg-[#262C36] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <CornerDownRight className="h-3 w-3 text-[#38BDF8]" />
                Insert
              </button>
              <button
                onClick={() => onAddToTimeline(activeItem, 'append')}
                disabled={activeItem.transcoding}
                title="Append marked In→Out clip to the end of Track V1"
                className="flex items-center gap-1 rounded bg-[#16A34A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#15803D] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                Add to Timeline
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
