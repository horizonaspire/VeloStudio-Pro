import React, { useRef, useState } from 'react';
import {
  ClipboardPaste,
  Compass,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Flag,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  Type,
  Upload,
  Volume2,
  Wind,
  Wrench,
  Clock,
  Mountain,
  Play,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  COLOR_LOOK_OPTIONS,
  HUD_STYLES,
  TRANSITION_OPTIONS,
} from '../data/hudCatalog';
import {
  computeTimelinePlacements,
  sampleTelemetryAtTime,
} from '../engine/telemetryParser';
import type {
  AudioConfig,
  ColorLook,
  CustomHudStyleDefinition,
  ExtraAudioClip,
  GraphicOverlayItem,
  HudConfig,
  HudFadeRange,
  IntroSlateConfig,
  MostValuableRiderConfig,
  OutroCardConfig,
  OverlayVideoClip,
  RiderTracker,
  RideTelemetry,
  SegmentZone,
  StudioProject,
  TextOverlay,
  TransitionAlignment,
  TransitionEasing,
  TransitionType,
  VideoClip,
  WidgetKey,
  WindNoiseLevel,
} from '../types/studio';

export type SelectionTarget =
  | { kind: 'clip'; id: string }
  | { kind: 'overlayVideo'; id: string }
  | { kind: 'transition'; id: string }
  | { kind: 'tracker'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'graphic'; id: string }
  | { kind: 'extraAudio'; id: string }
  | { kind: 'music' }
  | { kind: 'widget'; id: WidgetKey }
  | { kind: 'intro' }
  | { kind: 'mvr' }
  | { kind: 'outro' }
  | null;

interface RightInspectorProps {
  project: StudioProject;
  ride: RideTelemetry;
  activeCustomStyle: CustomHudStyleDefinition | null;
  selection: SelectionTarget;
  playheadSec: number;
  onClearSelection: () => void;
  onUpdateClip: (clipId: string, patch: Partial<VideoClip>) => void;
  onDeleteClip: (clipId: string) => void;
  onRelinkClipFile?: (clipId: string, file: File) => void;
  onTranscodeClip?: (clipId: string) => void;
  transcodingClipIds?: string[];
  clipStatusMap?: Record<string, { phase: 'uploading' | 'converting' | 'error'; message: string }>;
  hasCopiedClip: boolean;
  onCopyClip: (clipId?: string) => void;
  onPasteClip: () => void;
  onUpdateTracker: (trackerId: string, patch: Partial<RiderTracker>) => void;
  onAddOrUpdateTrackerKeyframe: (trackerId: string) => void;
  onAutoTrackRider?: (trackerId: string) => void;
  autoTrackBusyId?: string | null;
  autoTrackProgress?: { pct: number; label: string } | null;
  onDeleteTracker: (trackerId: string) => void;
  onUpdateText: (textId: string, patch: Partial<TextOverlay>) => void;
  onDeleteText: (textId: string) => void;
  onUpdateGraphic: (graphicId: string, patch: Partial<GraphicOverlayItem>) => void;
  onDeleteGraphic: (graphicId: string) => void;
  onUpdateOverlayVideo: (overlayId: string, patch: Partial<OverlayVideoClip>) => void;
  onDeleteOverlayVideo: (overlayId: string) => void;
  onUpdateExtraAudio: (audioId: string, patch: Partial<ExtraAudioClip>) => void;
  onDeleteExtraAudio: (audioId: string) => void;
  onSplitExtraAudio?: (audioId: string) => void;
  onDuplicateExtraAudio?: (audioId: string) => void;
  onSplitMusic?: () => void;
  onDeleteMusic?: () => void;
  onUpdateHud: (patch: Partial<HudConfig>) => void;
  onResetWidgets: () => void;
  onUpdateIntroSlate: (patch: Partial<IntroSlateConfig>) => void;
  onJumpToIntroSlate: (mode?: 'edit' | 'play' | 'act1' | 'act2' | 'act3') => void;
  onUpdateMvrCard: (patch: Partial<MostValuableRiderConfig>) => void;
  onJumpToMvrCard: () => void;
  onUpdateOutroCard: (patch: Partial<OutroCardConfig>) => void;
  onJumpToOutroCard: () => void;
  onUpdateSyncOffset: (ms: number) => void;
  onAutoSyncByClock: () => void;
  onImportTelemetryFile?: (file: File) => void;
  onOpenRideSyncStudio?: (clipId?: string) => void;
  onSetDriftPin: (pinNumber: 1 | 2) => void;
  onClearDriftPins: () => void;
  onMarkLapAtPlayhead: () => void;
  onClearCustomLaps: () => void;
  onAddSegment: (kind: 'climb' | 'sprint') => void;
  onUpdateSegment: (id: string, patch: Partial<SegmentZone>) => void;
  onDeleteSegment: (id: string) => void;
  onAddHudFadeRange: () => void;
  onUpdateHudFadeRange: (id: string, patch: Partial<HudFadeRange>) => void;
  onDeleteHudFadeRange: (id: string) => void;
  audioLevel01: number;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onPreviewTransitionCut: (clipId: string) => void;
  onApplyTransitionToAll: (
    transition: TransitionType,
    durationSec?: number,
    easing?: TransitionEasing,
    intensity?: number,
    alignment?: TransitionAlignment
  ) => void;
}

const ACCENT_SWATCHES = [
  '#2563EB',
  '#EAB308',
  '#EC4899',
  '#F97316',
  '#10B981',
  '#38BDF8',
  '#EF4444',
  '#D4AF37',
  '#FFFFFF',
];

const WIDGET_LABELS: { key: WidgetKey; label: string }[] = [
  { key: 'speed', label: 'Primary Speed / HUD Block' },
  { key: 'power', label: 'Power & Companion Tiles' },
  { key: 'elevation', label: 'ClimbPro Elevation Profile' },
  { key: 'map', label: 'Full-Color Route Map' },
  { key: 'ghost', label: 'Ghost Rider PR Delta' },
  { key: 'lap', label: 'Lap & Interval Split' },
  { key: 'segment', label: 'Climb / Sprint Segment Banner' },
  { key: 'proStrip', label: 'W/kg · Di2 · L/R · Temp Strip' },
  { key: 'location', label: 'Current Location Pin' },
  { key: 'leaderboard', label: 'Peloton Live Leaderboard' },
  { key: 'sponsor', label: 'Sponsor Mid-Roll Popup' },
  { key: 'poweredBy', label: 'Powered by FT Cycle Care' },
];

export const RightInspector: React.FC<RightInspectorProps> = ({
  project,
  ride,
  activeCustomStyle,
  selection,
  playheadSec,
  onClearSelection,
  onUpdateClip,
  onDeleteClip,
  onRelinkClipFile,
  onTranscodeClip,
  transcodingClipIds = [],
  clipStatusMap = {},
  hasCopiedClip,
  onCopyClip,
  onPasteClip,
  onUpdateTracker,
  onAddOrUpdateTrackerKeyframe,
  onAutoTrackRider,
  autoTrackBusyId,
  autoTrackProgress,
  onDeleteTracker,
  onUpdateText,
  onDeleteText,
  onUpdateGraphic,
  onDeleteGraphic,
  onUpdateOverlayVideo,
  onDeleteOverlayVideo,
  onUpdateExtraAudio,
  onDeleteExtraAudio,
  onSplitExtraAudio,
  onDuplicateExtraAudio,
  onSplitMusic,
  onDeleteMusic,
  onUpdateHud,
  onResetWidgets,
  onUpdateIntroSlate,
  onJumpToIntroSlate,
  onUpdateMvrCard,
  onJumpToMvrCard,
  onUpdateOutroCard,
  onJumpToOutroCard,
  onUpdateSyncOffset,
  onAutoSyncByClock,
  onImportTelemetryFile,
  onOpenRideSyncStudio,
  onSetDriftPin,
  onClearDriftPins,
  onMarkLapAtPlayhead,
  onClearCustomLaps,
  onAddSegment,
  onUpdateSegment,
  onDeleteSegment,
  onAddHudFadeRange,
  onUpdateHudFadeRange,
  onDeleteHudFadeRange,
  audioLevel01,
  onUpdateAudio,
  onPreviewTransitionCut,
  onApplyTransitionToAll,
}) => {
  const mvrPhotoInputRef = useRef<HTMLInputElement>(null);
  const introBgInputRef = useRef<HTMLInputElement>(null);
  const clipFitInputRef = useRef<HTMLInputElement>(null);
  const clipRelinkInputRef = useRef<HTMLInputElement>(null);
  const [newRosterRider, setNewRosterRider] = useState('');

  const selectedClip =
    selection?.kind === 'clip'
      ? project.clips.find((c) => c.id === selection.id) ?? null
      : null;
  const selectedTransitionClip =
    selection?.kind === 'transition'
      ? project.clips.find((c) => c.id === selection.id) ?? null
      : null;
  const selectedTransitionIdx = selectedTransitionClip
    ? project.clips.findIndex((c) => c.id === selectedTransitionClip.id)
    : -1;
  const selectedTransitionNextClip =
    selectedTransitionIdx >= 0 && selectedTransitionIdx < project.clips.length - 1
      ? project.clips[selectedTransitionIdx + 1]
      : null;
  const selectedTracker =
    selection?.kind === 'tracker'
      ? project.riderTrackers.find((t) => t.id === selection.id) ?? null
      : null;
  const selectedText =
    selection?.kind === 'text'
      ? project.textOverlays.find((t) => t.id === selection.id) ?? null
      : null;
  const selectedGraphic =
    selection?.kind === 'graphic'
      ? (project.graphicOverlays ?? []).find((g) => g.id === selection.id) ?? null
      : null;
  const selectedOverlayVideo =
    selection?.kind === 'overlayVideo'
      ? (project.overlayVideoClips ?? []).find((ov) => ov.id === selection.id) ?? null
      : null;
  const selectedExtraAudio =
    selection?.kind === 'extraAudio'
      ? (project.extraAudioClips ?? []).find((ea) => ea.id === selection.id) ?? null
      : null;
  const selectedWidgetKey = selection?.kind === 'widget' ? selection.id : null;
  const isMusicSelected = selection?.kind === 'music';
  const isIntroSelected = selection?.kind === 'intro';
  const isMvrSelected = selection?.kind === 'mvr';
  const isOutroSelected = selection?.kind === 'outro';

  const introSlate: IntroSlateConfig = project.introSlate ?? {
    enabled: true,
    durationSec: 7,
    rideTitle: ride.name.replace(/_/g, ' '),
    dateLabel: 'SUNDAY FAST PACK · 06:15 ROLLOUT',
    routeLabel: `${ride.summary.totalDistanceKm.toFixed(1)} KM · +${Math.round(ride.summary.totalElevationGainM)} M`,
    weatherLabel: '24°C · CLEAR ROADS',
    roster: ['LEAD RIDER'],
    showFtSponsor: true,
    style: 'velong-hype',
    soundMode: 'freewheel-drop',
    theme: 'velong',
    brandName: 'VELONG COMMUNITY',
    hypeTagline: '72T FREEWHEEL ENGAGED',
    rosterTitle: 'STARTING PELOTON',
    leadRiderBadge: 'LEAD',
    footerText: '',
    showRouteMap: true,
    showRoster: true,
    showVelongLogo: true,
    backgroundImageUrl: null,
  };

  const activeStyle =
    HUD_STYLES.find((s) => s.id === project.hud.styleId) ?? HUD_STYLES[0];

  const mvr = project.mvrCard ?? {
    enabled: true,
    clubLabel: 'VELONG COMMUNITY',
    awardTitle: 'MOST VALUABLE RIDER',
    riderName: 'M. ROSSI',
    subtitle: 'VELONG COMMUNITY · ATTACK OF THE DAY',
    photoDataUrl: null,
    stat1Label: 'PEAK POWER',
    stat1Value: '642 W',
    stat2Label: 'TOP SPEED',
    stat2Value: '68.4 km/h',
    stat3Label: 'AVG EFFORT',
    stat3Value: '4.18 W/kg',
    durationSec: 4,
    theme: 'velong' as const,
    showSponsorPlate: true,
    footerText: 'PRESENTED BY FT CYCLE CARE  ·  VELONG CLUB',
  };

  const outro = project.outroCard ?? {
    enabled: project.hud.showOutroCard,
    durationSec: 4,
    kickerLabel: 'RIDE SUMMARY',
    title: '',
    subtitle: 'VELONG COMMUNITY · SUNDAY PELOTON',
    theme: 'velong' as const,
    showRouteMap: true,
    showPoweredByBadge: true,
    footerText: '',
    stat1Label: 'DISTANCE',
    stat1Value: '',
    stat2Label: 'ELEVATION GAIN',
    stat2Value: '',
    stat3Label: 'AVG / MAX SPEED',
    stat3Value: '',
    stat4Label: 'AVG POWER',
    stat4Value: '',
  };

  return (
    <aside className="flex h-full w-[296px] shrink-0 flex-col border-l border-white/[0.08] bg-[#181B20] select-none">
      <input
        ref={mvrPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                onUpdateMvrCard({ photoDataUrl: reader.result, enabled: true });
              }
            };
            reader.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={introBgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                onUpdateIntroSlate({ backgroundImageUrl: reader.result, enabled: true });
              }
            };
            reader.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={clipFitInputRef}
        type="file"
        accept=".fit,.fitt,.gpx,.tcx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onImportTelemetryFile) onImportTelemetryFile(f);
          e.target.value = '';
        }}
      />

      {/* Contextual Header */}
      <div className="flex h-10 items-center justify-between border-b border-white/[0.08] px-3.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 truncate">
          {selectedClip && (
            <>
              <Film className="h-3.5 w-3.5 text-[#3B82F6]" />
              Clip Inspector
            </>
          )}
          {selectedTransitionClip && (
            <>
              <Wand2 className="h-3.5 w-3.5 text-[#F59E0B]" />
              Effect Controls · Transition
            </>
          )}
          {selectedTracker && (
            <>
              <Crosshair className="h-3.5 w-3.5 text-[#F59E0B]" />
              Rider Tracker
            </>
          )}
          {selectedText && (
            <>
              <Type className="h-3.5 w-3.5 text-sky-400" />
              Text Overlay
            </>
          )}
          {selectedGraphic && (
            <>
              <ImageIcon className="h-3.5 w-3.5 text-pink-400" />
              Graphic Layer
            </>
          )}
          {selectedOverlayVideo && (
            <>
              <Layers className="h-3.5 w-3.5 text-[#38BDF8]" />
              Overlay Video Layer
            </>
          )}
          {selectedExtraAudio && (
            <>
              <Volume2 className="h-3.5 w-3.5 text-teal-400" />
              Stacked Audio Layer
            </>
          )}
          {isMusicSelected && (
            <>
              <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
              Main Music Track (A2)
            </>
          )}
          {isIntroSelected && (
            <>
              <Play className="h-3.5 w-3.5 text-[#38BDF8]" />
              Intro Card Editor
            </>
          )}
          {isMvrSelected && (
            <>
              <Trophy className="h-3.5 w-3.5 text-[#F59E0B]" />
              MVR Card Editor
            </>
          )}
          {isOutroSelected && (
            <>
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              Outro Card Editor
            </>
          )}
          {!selectedClip &&
            !selectedTransitionClip &&
            !selectedTracker &&
            !selectedText &&
            !selectedGraphic &&
            !selectedOverlayVideo &&
            !selectedExtraAudio &&
            !isMusicSelected &&
            !isIntroSelected &&
            !isMvrSelected &&
            !isOutroSelected && (
              <>
                <Sliders className="h-3.5 w-3.5 text-[#3B82F6]" />
                HUD &amp; Sync Inspector
              </>
            )}
        </div>
        {selection && (
          <button
            onClick={onClearSelection}
            className="text-[11px] font-medium text-slate-400 hover:text-white"
          >
            HUD Global
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* ============== TRANSITION EFFECT CONTROLS (PREMIERE PRO STYLE) ============== */}
        {selectedTransitionClip && (
          <div className="space-y-4">
            <div className="rounded-md border border-white/[0.08] bg-[#13161C] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-100">
                    Cut {selectedTransitionIdx + 1} Transition
                  </div>
                  <div className="truncate font-mono-tabular text-[10px] text-slate-400">
                    {selectedTransitionClip.name.replace(/\.[^.]+$/, '')} →{' '}
                    {selectedTransitionNextClip?.name.replace(/\.[^.]+$/, '') ?? 'End'}
                  </div>
                </div>
                <button
                  onClick={() => onPreviewTransitionCut(selectedTransitionClip.id)}
                  className="flex shrink-0 items-center gap-1 rounded bg-[#2680EB] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D6FD1] transition-colors"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Preview
                </button>
              </div>
            </div>

            {/* Transition Type */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-200">Transition Effect</label>
              <select
                value={selectedTransitionClip.transitionOut}
                onChange={(e) => {
                  const nextType = e.target.value as TransitionType;
                  const meta = TRANSITION_OPTIONS.find((t) => t.id === nextType);
                  onUpdateClip(selectedTransitionClip.id, {
                    transitionOut: nextType,
                    transitionDurationSec:
                      nextType === 'cut'
                        ? 0
                        : selectedTransitionClip.transitionDurationSec > 0.1
                        ? selectedTransitionClip.transitionDurationSec
                        : meta?.defaultDurationSec ?? 0.6,
                  });
                }}
                className="w-full rounded border border-white/12 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#2680EB] focus:outline-none"
              >
                <option value="cut">Hard Cut (Remove Transition)</option>
                <optgroup label="Motion & Speed (Road Cycling)">
                  {TRANSITION_OPTIONS.filter((t) => t.category === 'Motion & Speed').map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Light & Cinema">
                  {TRANSITION_OPTIONS.filter((t) => t.category === 'Light & Cinema').map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Broadcast Wipes">
                  {TRANSITION_OPTIONS.filter((t) => t.category === 'Broadcast Wipes').map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {selectedTransitionClip.transitionOut !== 'cut' && (
              <>
                {/* Duration + Quick Presets */}
                <div className="space-y-2 border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">Duration</span>
                    <span className="font-mono-tabular font-semibold text-[#3892F3]">
                      {selectedTransitionClip.transitionDurationSec.toFixed(2)}s ·{' '}
                      {Math.round(selectedTransitionClip.transitionDurationSec * 30)}f
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    value={selectedTransitionClip.transitionDurationSec}
                    onChange={(e) =>
                      onUpdateClip(selectedTransitionClip.id, {
                        transitionDurationSec: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[0.3, 0.55, 0.85, 1.4].map((d) => (
                      <button
                        key={d}
                        onClick={() =>
                          onUpdateClip(selectedTransitionClip.id, {
                            transitionDurationSec: d,
                          })
                        }
                        className={`rounded border py-1 font-mono-tabular text-[10px] font-medium ${
                          Math.abs(selectedTransitionClip.transitionDurationSec - d) < 0.04
                            ? 'border-[#2680EB] bg-[#2680EB] text-white'
                            : 'border-white/10 bg-[#14171D] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {d}s
                      </button>
                    ))}
                  </div>
                </div>

                {/* Easing Motion Curve */}
                <div className="space-y-2 border-t border-white/[0.08] pt-3">
                  <span className="text-xs font-medium text-slate-200">Motion Curve (Easing)</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'smooth', label: 'Smooth Ease' },
                        { id: 'snappy', label: 'Snappy Whip' },
                        { id: 'linear', label: 'Linear' },
                        { id: 'bounce', label: 'Spring Snap' },
                      ] as { id: TransitionEasing; label: string }[]
                    ).map((ease) => {
                      const active =
                        (selectedTransitionClip.transitionEasing ?? 'smooth') === ease.id;
                      return (
                        <button
                          key={ease.id}
                          onClick={() =>
                            onUpdateClip(selectedTransitionClip.id, {
                              transitionEasing: ease.id,
                            })
                          }
                          className={`rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#2680EB] bg-[#2680EB]/20 text-white'
                              : 'border-white/10 bg-[#14171D] text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {ease.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Effect Intensity / Punch */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">Intensity / Motion Blur</span>
                    <span className="font-mono-tabular text-slate-200">
                      {Math.round((selectedTransitionClip.transitionIntensity ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.5}
                    step={0.05}
                    value={selectedTransitionClip.transitionIntensity ?? 1.0}
                    onChange={(e) =>
                      onUpdateClip(selectedTransitionClip.id, {
                        transitionIntensity: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Premiere Pro Cut Alignment */}
                <div className="space-y-2 border-t border-white/[0.08] pt-3">
                  <span className="text-xs font-medium text-slate-200">Alignment</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'center', label: 'Center at Cut' },
                        { id: 'start', label: 'Start at Cut' },
                        { id: 'end', label: 'End at Cut' },
                      ] as { id: TransitionAlignment; label: string }[]
                    ).map((al) => {
                      const active =
                        (selectedTransitionClip.transitionAlignment ?? 'center') === al.id;
                      return (
                        <button
                          key={al.id}
                          onClick={() =>
                            onUpdateClip(selectedTransitionClip.id, {
                              transitionAlignment: al.id,
                            })
                          }
                          className={`rounded border px-1.5 py-1.5 text-[10px] font-medium transition-colors ${
                            active
                              ? 'border-[#2680EB] bg-[#2680EB]/20 text-white'
                              : 'border-white/10 bg-[#14171D] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {al.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Actions */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                  <button
                    onClick={() =>
                      onApplyTransitionToAll(
                        selectedTransitionClip.transitionOut,
                        selectedTransitionClip.transitionDurationSec,
                        selectedTransitionClip.transitionEasing,
                        selectedTransitionClip.transitionIntensity,
                        selectedTransitionClip.transitionAlignment
                      )
                    }
                    className="w-full rounded border border-[#2680EB]/45 bg-[#2680EB]/15 py-1.5 text-xs font-semibold text-[#93C5FD] hover:bg-[#2680EB] hover:text-white transition-colors"
                  >
                    Apply Settings to All Cuts
                  </button>
                  <button
                    onClick={() =>
                      onUpdateClip(selectedTransitionClip.id, {
                        transitionOut: 'cut',
                        transitionDurationSec: 0,
                      })
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Transition
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {/* ============== VIDEO CLIP INSPECTOR ============== */}
        {selectedClip && (
          <div className="space-y-4">
            <div>
              <div className="truncate text-xs font-semibold text-slate-100">
                {selectedClip.name}
              </div>
              <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-400">
                Source {selectedClip.sourceDurationSec.toFixed(1)}s · Effective{' '}
                {(
                  (selectedClip.trimEndSec - selectedClip.trimStartSec) /
                  selectedClip.speedMultiplier
                ).toFixed(1)}
                s
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onCopyClip(selectedClip.id)}
                  className="flex items-center justify-center gap-1.5 rounded border border-white/10 bg-[#14171D] px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#3B82F6] hover:text-white transition-colors"
                >
                  <Copy className="h-3 w-3 text-[#60A5FA]" />
                  Copy (Ctrl+C)
                </button>
                <button
                  onClick={onPasteClip}
                  disabled={!hasCopiedClip}
                  className="flex items-center justify-center gap-1.5 rounded border border-[#2563EB]/45 bg-[#2563EB]/15 px-2 py-1.5 text-[11px] font-medium text-[#93C5FD] hover:bg-[#2563EB]/25 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ClipboardPaste className="h-3 w-3" />
                  Paste (Ctrl+V)
                </button>
              </div>

              {selectedClip.sourceType === 'file' && (onRelinkClipFile || onTranscodeClip) && (
                <div className="mt-2 space-y-1.5">
                  <input
                    ref={clipRelinkInputRef}
                    type="file"
                    accept="video/*,.mov,.mp4,.m4v,.mkv,.webm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && onRelinkClipFile) {
                        onRelinkClipFile(selectedClip.id, f);
                      }
                      e.target.value = '';
                    }}
                  />
                  {clipStatusMap[selectedClip.id]?.phase === 'error' && (
                    <div className="rounded border border-amber-500/45 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-amber-200">
                      {clipStatusMap[selectedClip.id]?.message}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    {onRelinkClipFile && (
                      <button
                        type="button"
                        disabled={transcodingClipIds.includes(selectedClip.id)}
                        onClick={() => clipRelinkInputRef.current?.click()}
                        className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                          !selectedClip.videoUrl || clipStatusMap[selectedClip.id]?.phase === 'error'
                            ? 'border-amber-400/70 bg-amber-500/25 text-amber-100 hover:bg-amber-500/40'
                            : 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                        }`}
                        title="Pick the original video file from your computer to relink & re-convert"
                      >
                        <Link2 className="h-3 w-3" />
                        Relink Video
                      </button>
                    )}
                    {onTranscodeClip && (
                      <button
                        type="button"
                        disabled={transcodingClipIds.includes(selectedClip.id)}
                        onClick={() => onTranscodeClip(selectedClip.id)}
                        className="flex items-center justify-center gap-1.5 rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 transition-colors"
                        title="Re-convert this clip to seek-friendly H.264 MP4"
                      >
                        {transcodingClipIds.includes(selectedClip.id) ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Wrench className="h-3 w-3" />
                        )}
                        {transcodingClipIds.includes(selectedClip.id) ? 'Fixing...' : 'Fix Format'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Per-Clip FIT Telemetry & Map Position Sync */}
            {(() => {
              const clipPlacement = computeTimelinePlacements(project.clips).placements.find(
                (p) => p.clip.id === selectedClip.id
              );
              const maxRideSec = Math.max(1, Math.floor(ride.summary.durationSec));
              const currentClipRideSec = Math.max(
                0,
                Math.min(
                  maxRideSec,
                  typeof selectedClip.rideStartSec === 'number'
                    ? selectedClip.rideStartSec
                    : clipPlacement?.rideStartSec ?? 0
                )
              );
              const startSample =
                ride.samples.length > 0
                  ? sampleTelemetryAtTime(ride, currentClipRideSec).sample
                  : null;
              const isImperial = project.hud.units === 'imperial';
              const distVal = startSample
                ? isImperial
                  ? `${(startSample.distanceKm * 0.621371).toFixed(1)} mi`
                  : `${startSample.distanceKm.toFixed(1)} km`
                : '0.0 km';
              const speedVal = startSample
                ? isImperial
                  ? `${(startSample.speedKph * 0.621371).toFixed(1)} mph`
                  : `${startSample.speedKph.toFixed(1)} km/h`
                : '0 km/h';
              const hrs = Math.floor(currentClipRideSec / 3600);
              const mins = Math.floor((currentClipRideSec % 3600) / 60);
              const secs = Math.floor(currentClipRideSec % 60);
              const rideClockStr =
                hrs > 0
                  ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
                  : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

              const syncBadge =
                selectedClip.syncSource === 'gps'
                  ? { label: 'GPS Locked', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' }
                  : selectedClip.syncSource === 'anchor'
                  ? { label: 'Anchor Synced', cls: 'border-violet-500/40 bg-violet-500/15 text-violet-200' }
                  : selectedClip.syncSource === 'clock'
                  ? { label: 'Clock Synced', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' }
                  : selectedClip.syncSource === 'manual'
                  ? { label: 'Manual Lock', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' }
                  : { label: 'Estimated', cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300' };

              const setClipRideSec = (nextSec: number) => {
                const clamped = Number(Math.max(0, Math.min(maxRideSec, nextSec)).toFixed(1));
                onUpdateClip(selectedClip.id, {
                  rideStartSec: clamped,
                  syncSource: 'manual',
                });
              };

              return (
                <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <MapPin className="h-3.5 w-3.5 text-[#F59E0B]" />
                      FIT &amp; Map Sync (This Clip)
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${syncBadge.cls}`}
                    >
                      {syncBadge.label}
                    </span>
                  </div>

                  {ride.sourceFormat === 'DEMO' ? (
                    <div className="space-y-1.5 rounded border border-amber-500/40 bg-amber-500/10 p-2">
                      <div className="text-[11px] font-medium text-amber-200">
                        Demo Ride (Stelvio Pass · 75s) is active
                      </div>
                      <p className="text-[10px] leading-relaxed text-amber-200/80">
                        Your real .FIT file isn&apos;t loaded yet, so clips are clamping to the 75s demo speed. Load your .FIT/.GPX file once — it will stay saved automatically.
                      </p>
                      {onImportTelemetryFile && (
                        <button
                          onClick={() => clipFitInputRef.current?.click()}
                          className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-400/50 bg-amber-500/20 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 transition-colors"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Load .FIT / .GPX File Now
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded border border-white/[0.06] bg-[#111317] px-2 py-1 text-[10px] text-slate-400">
                      <span className="truncate font-medium text-slate-300">
                        {ride.sourceFormat}: {ride.name}
                      </span>
                      <span className="shrink-0 font-mono-tabular text-slate-400">
                        {ride.summary.totalDistanceKm} km
                      </span>
                    </div>
                  )}

                  {/* Live telemetry readout at clip start */}
                  <div className="grid grid-cols-4 gap-1 rounded border border-white/[0.07] bg-[#14171D] p-1.5 text-center">
                    <div>
                      <div className="text-[9px] uppercase text-slate-500">Ride</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-slate-100">
                        {rideClockStr}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase text-slate-500">Dist</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-[#F59E0B]">
                        {distVal}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase text-slate-500">Speed</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-sky-300">
                        {speedVal}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase text-slate-500">Power</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-emerald-300">
                        {startSample ? `${Math.round(startSample.powerW)}W` : '0W'}
                      </div>
                    </div>
                  </div>

                  {/* Direct ride-position scrubber */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Clip starts at ride time</span>
                      <span className="font-mono-tabular text-slate-200">
                        {rideClockStr} / {Math.floor(maxRideSec / 60)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxRideSec}
                      step={1}
                      value={Math.round(currentClipRideSec)}
                      onChange={(e) => setClipRideSec(parseFloat(e.target.value))}
                      className="studio-slider w-full"
                    />
                  </div>

                  {/* Fine & coarse ride-position nudge buttons */}
                  <div className="grid grid-cols-6 gap-1">
                    {[
                      { d: -60, lbl: '-1m' },
                      { d: -10, lbl: '-10s' },
                      { d: -1, lbl: '-1s' },
                      { d: 1, lbl: '+1s' },
                      { d: 10, lbl: '+10s' },
                      { d: 60, lbl: '+1m' },
                    ].map(({ d, lbl }) => (
                      <button
                        key={lbl}
                        onClick={() => setClipRideSec(currentClipRideSec + d)}
                        className="rounded border border-white/10 bg-[#14171D] py-1 font-mono-tabular text-[10px] text-slate-300 hover:border-white/25 hover:text-white"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {onOpenRideSyncStudio && (
                    <button
                      onClick={() => onOpenRideSyncStudio(selectedClip.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-400/45 bg-amber-500/15 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25 transition-colors"
                    >
                      <Compass className="h-3.5 w-3.5 text-amber-300" />
                      Open Visual Map &amp; FIT Sync Studio
                    </button>
                  )}
                  <button
                    onClick={onAutoSyncByClock}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/35 bg-emerald-500/12 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 transition-colors"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Auto-Sync All Clips (GPS &amp; Clock)
                  </button>
                  <p className="text-[10px] leading-relaxed text-slate-500">
                    Click a road on the interactive map or scrub above to lock this clip to its exact speed, power, and GPS route position.
                  </p>
                </div>
              );
            })()}

            {/* Telemetry-Synced Speed Ramping */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">Telemetry-Synced Speed Ramp</span>
                <span className="font-mono-tabular font-semibold text-[#F59E0B]">
                  {selectedClip.speedMultiplier.toFixed(2)}x
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[0.5, 1, 2, 4, 8].map((sp) => (
                  <button
                    key={sp}
                    onClick={() => onUpdateClip(selectedClip.id, { speedMultiplier: sp })}
                    className={`rounded py-1 font-mono-tabular text-[11px] font-medium border ${
                      Math.abs(selectedClip.speedMultiplier - sp) < 0.05
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                        : 'border-white/10 bg-[#14171D] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0.5}
                max={8}
                step={0.25}
                value={selectedClip.speedMultiplier}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    speedMultiplier: parseFloat(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
              <p className="text-[10px] text-slate-500">
                Speed, power, climb dot, and route map stay locked in real-time sync during slow-mo or timelapse.
              </p>
            </div>

            {/* 5 Road Film Color Looks */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <span className="text-xs font-medium text-slate-200">Road Film Color Look</span>
              <div className="space-y-1">
                {COLOR_LOOK_OPTIONS.map((look) => (
                  <button
                    key={look.id}
                    onClick={() =>
                      onUpdateClip(selectedClip.id, { colorLook: look.id as ColorLook })
                    }
                    className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-xs ${
                      selectedClip.colorLook === look.id
                        ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                        : 'border-white/[0.07] bg-[#14171D] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span>{look.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Handlebar Buzz Stabilization */}
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-2.5 py-2">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Handlebar Buzz Stabilization
                </div>
                <div className="text-[10px] text-slate-500">
                  Smooths rough asphalt micro-vibrations
                </div>
              </div>
              <input
                type="checkbox"
                checked={selectedClip.stabilize}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { stabilize: e.target.checked })
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>

            {/* Outgoing Clip Transition (8 types) */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <span className="text-xs font-medium text-slate-200">Outgoing Transition</span>
              <select
                value={selectedClip.transitionOut}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    transitionOut: e.target.value as TransitionType,
                  })
                }
                className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#2563EB] focus:outline-none"
              >
                {TRANSITION_OPTIONS.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.label}
                  </option>
                ))}
              </select>
              {selectedClip.transitionOut !== 'cut' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Duration</span>
                    <span className="font-mono-tabular text-slate-200">
                      {selectedClip.transitionDurationSec.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.1}
                    value={selectedClip.transitionDurationSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        transitionDurationSec: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              )}
            </div>

            {project.clips.length > 1 && (
              <button
                onClick={() => onDeleteClip(selectedClip.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove Clip from Timeline
              </button>
            )}
          </div>
        )}

        {/* ============== MOVING RIDER TRACKER INSPECTOR ============== */}
        {selectedTracker && (
          <div className="space-y-3.5">
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-400">Rider Name</span>
                <input
                  value={selectedTracker.riderName}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, { riderName: e.target.value })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-400">Role / Tag Label</span>
                <input
                  value={selectedTracker.subLabel}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, { subLabel: e.target.value })
                  }
                  placeholder="LEAD, SPRINTER, KOM..."
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.07] bg-[#14171D] px-2.5 py-2 text-xs">
                <span className="text-slate-200">Append Live Speed Readout</span>
                <input
                  type="checkbox"
                  checked={selectedTracker.showLiveMetrics}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, {
                      showLiveMetrics: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Start (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0}
                  value={Number(selectedTracker.startTimeSec.toFixed(1))}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, {
                      startTimeSec: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">End (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  value={Number(selectedTracker.endTimeSec.toFixed(1))}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, {
                      endTimeSec: Math.max(
                        selectedTracker.startTimeSec + 0.5,
                        parseFloat(e.target.value) || 5
                      ),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-slate-400">Pointer Style &amp; Accent</span>
              <div className="grid grid-cols-3 gap-1">
                {(['ring', 'solid', 'crosshair'] as const).map((ds) => (
                  <button
                    key={ds}
                    onClick={() => onUpdateTracker(selectedTracker.id, { dotStyle: ds })}
                    className={`rounded border py-1 text-[11px] capitalize ${
                      selectedTracker.dotStyle === ds
                        ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                        : 'border-white/10 bg-[#14171D] text-slate-400'
                    }`}
                  >
                    {ds}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {ACCENT_SWATCHES.slice(0, 7).map((c) => (
                  <button
                    key={c}
                    onClick={() => onUpdateTracker(selectedTracker.id, { color: c })}
                    className={`h-5 w-5 rounded-full border ${
                      selectedTracker.color === c ? 'border-white scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Pointer Length</span>
                <span className="font-mono-tabular text-slate-200">
                  {selectedTracker.pointerLength}px
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={120}
                value={selectedTracker.pointerLength}
                onChange={(e) =>
                  onUpdateTracker(selectedTracker.id, {
                    pointerLength: parseInt(e.target.value, 10),
                  })
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Card Opacity</span>
                <span className="font-mono-tabular text-slate-200">
                  {Math.round(selectedTracker.pillOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={selectedTracker.pillOpacity}
                onChange={(e) =>
                  onUpdateTracker(selectedTracker.id, {
                    pillOpacity: parseFloat(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </div>

            {/* 1-Keyframe Automatic Rider Tracking + Bezier Path Easing */}
            <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-200">
                  Auto-Track &amp; Bezier Motion
                </span>
                <span className="font-mono-tabular text-[10px] text-amber-300">
                  {selectedTracker.keyframes.length} {selectedTracker.keyframes.length === 1 ? 'key' : 'keys'}
                </span>
              </div>

              {onAutoTrackRider && (
                <button
                  type="button"
                  disabled={autoTrackBusyId === selectedTracker.id}
                  onClick={() => onAutoTrackRider(selectedTracker.id)}
                  className={`flex w-full items-center justify-center gap-1.5 rounded border py-1.5 text-[11px] font-semibold transition-colors ${
                    autoTrackBusyId === selectedTracker.id
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 cursor-wait'
                      : 'border-[#2563EB]/60 bg-[#2563EB]/20 text-sky-100 hover:bg-[#2563EB] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {autoTrackBusyId === selectedTracker.id
                    ? autoTrackProgress?.label || 'Tracking rider...'
                    : selectedTracker.autoTracked
                    ? 'Re-Track Rider from 1 Keyframe'
                    : 'Auto-Track Rider (1 Keyframe)'}
                </button>
              )}

              {autoTrackBusyId === selectedTracker.id && autoTrackProgress && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#111317]">
                  <div
                    className="h-full bg-[#3892F3] transition-all"
                    style={{ width: `${Math.round(autoTrackProgress.pct * 100)}%` }}
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                <span>Auto-follow from single keyframe</span>
                <input
                  type="checkbox"
                  checked={selectedTracker.autoTrack !== false}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, { autoTrack: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[#2563EB]"
                />
              </label>

              {/* Bezier Easing Mode */}
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">Path Easing Curve</span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'cubic-bezier', label: 'Cubic Bezier' },
                      { id: 'ease-in-out', label: 'Ease In-Out' },
                      { id: 'catmull-rom', label: 'Curved Spline' },
                      { id: 'linear', label: 'Linear' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      onClick={() => onUpdateTracker(selectedTracker.id, { easing: mode.id })}
                      className={`rounded border py-1 text-[10.5px] font-medium transition-colors ${
                        (selectedTracker.easing ?? 'cubic-bezier') === mode.id
                          ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                          : 'border-white/10 bg-[#14171D] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bezier Tension / Smoothing */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Bezier Smoothness</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round((selectedTracker.smoothing ?? 0.75) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedTracker.smoothing ?? 0.75}
                  onChange={(e) =>
                    onUpdateTracker(selectedTracker.id, {
                      smoothing: parseFloat(e.target.value),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  onClick={() => onAddOrUpdateTrackerKeyframe(selectedTracker.id)}
                  className="flex flex-1 items-center justify-center gap-1 rounded bg-[#20242B] border border-white/10 px-2 py-1 text-[11px] font-medium text-slate-100 hover:border-[#F59E0B]"
                >
                  <Plus className="h-3 w-3" /> Key @ {playheadSec.toFixed(1)}s
                </button>
                {selectedTracker.keyframes.length > 1 && (
                  <button
                    onClick={() => {
                      const anchor = selectedTracker.anchorKeyframe ?? selectedTracker.keyframes[0];
                      onUpdateTracker(selectedTracker.id, {
                        keyframes: [anchor],
                        autoTracked: false,
                      });
                    }}
                    title="Reset back to 1 keyframe"
                    className="rounded border border-white/10 bg-[#14171D] px-2 py-1 text-[10.5px] text-slate-400 hover:text-white"
                  >
                    1 Key
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-500">
                Drop 1 pin on any rider and click Auto-Track, or drag on another frame to curve a smooth Bezier path.
              </p>
            </div>

            <button
              onClick={() => onDeleteTracker(selectedTracker.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Rider Tracker
            </button>
          </div>
        )}

        {/* ============== TIMED TEXT INSPECTOR ============== */}
        {selectedText && (
          <div className="space-y-3.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Headline Text</span>
              <input
                value={selectedText.text}
                onChange={(e) => onUpdateText(selectedText.id, { text: e.target.value })}
                className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Subtitle (Optional)</span>
              <input
                value={selectedText.subText ?? ''}
                onChange={(e) => onUpdateText(selectedText.id, { subText: e.target.value })}
                className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Font Family</span>
              <select
                value={selectedText.fontFamily}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    fontFamily: e.target.value as TextOverlay['fontFamily'],
                  })
                }
                className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="Barlow Condensed">Barlow Condensed (Broadcast)</option>
                <option value="Plus Jakarta Sans">Plus Jakarta Sans (Clean Modern)</option>
                <option value="Playfair Display">Playfair Display (Editorial Serif)</option>
                <option value="JetBrains Mono">JetBrains Mono (Journal)</option>
              </select>
            </label>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Font Size</span>
                <span className="font-mono-tabular text-slate-200">
                  {selectedText.fontSize}px
                </span>
              </div>
              <input
                type="range"
                min={18}
                max={86}
                value={selectedText.fontSize}
                onChange={(e) =>
                  onUpdateText(selectedText.id, { fontSize: parseInt(e.target.value, 10) })
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-slate-400">Backdrop Style</span>
              <div className="grid grid-cols-4 gap-1">
                {(['none', 'shadow', 'frosted', 'solid'] as const).map((bd) => (
                  <button
                    key={bd}
                    onClick={() => onUpdateText(selectedText.id, { backdrop: bd })}
                    className={`rounded border py-1 text-[11px] capitalize ${
                      selectedText.backdrop === bd
                        ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                        : 'border-white/10 bg-[#14171D] text-slate-400'
                    }`}
                  >
                    {bd}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Start (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0}
                  value={Number(selectedText.startTimeSec.toFixed(1))}
                  onChange={(e) =>
                    onUpdateText(selectedText.id, {
                      startTimeSec: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">End (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  value={Number(selectedText.endTimeSec.toFixed(1))}
                  onChange={(e) =>
                    onUpdateText(selectedText.id, {
                      endTimeSec: Math.max(
                        selectedText.startTimeSec + 0.5,
                        parseFloat(e.target.value) || 4
                      ),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ACCENT_SWATCHES.map((c) => (
                <button
                  key={c}
                  onClick={() => onUpdateText(selectedText.id, { color: c })}
                  className={`h-5 w-5 rounded-full border ${
                    selectedText.color === c ? 'border-white scale-110' : 'border-white/20'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <button
              onClick={() => onDeleteText(selectedText.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Text Overlay
            </button>
          </div>
        )}

        {/* ============== INTRO CARD EDITOR ============== */}
        {isIntroSelected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-2.5 py-2">
              <div>
                <div className="text-xs font-semibold text-slate-100">Show Opening Intro Card</div>
                <div className="text-[10px] text-slate-500">Plays at 0.0s before ride footage</div>
              </div>
              <input
                type="checkbox"
                checked={introSlate.enabled}
                onChange={(e) => onUpdateIntroSlate({ enabled: e.target.checked })}
                className="h-4 w-4 accent-[#38BDF8]"
              />
            </div>

            {/* Live Phase Scrubbing Buttons (Act 1 / Act 2 / Act 3) */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-medium text-slate-400">
                Preview Intro Moment on Stage
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => onJumpToIntroSlate('act1')}
                  className="rounded border border-white/10 bg-[#14171D] py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400/60 hover:text-white transition-colors"
                >
                  Act 1 · Spin-Up
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToIntroSlate('act2')}
                  className="rounded border border-white/10 bg-[#14171D] py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400/60 hover:text-white transition-colors"
                >
                  Act 2 · Title
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToIntroSlate('act3')}
                  className="rounded border border-white/10 bg-[#14171D] py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400/60 hover:text-white transition-colors"
                >
                  Act 3 · Roster
                </button>
              </div>
            </div>

            {/* Visual Style, Audio & Duration */}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Visual Style</span>
                <select
                  value={introSlate.style ?? 'velong-hype'}
                  onChange={(e) =>
                    onUpdateIntroSlate({
                      style: e.target.value as 'velong-hype' | 'peloton-classic',
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1.5 text-[11px] font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="velong-hype">Velong 72T Hype</option>
                  <option value="peloton-classic">Classic Roll-Call</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Duration</span>
                <select
                  value={introSlate.durationSec}
                  onChange={(e) =>
                    onUpdateIntroSlate({ durationSec: parseFloat(e.target.value) })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1.5 font-mono-tabular text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  {[3, 4, 5, 6, 7, 8, 10, 12].map((s) => (
                    <option key={s} value={s}>
                      {s}s{s === 7 ? ' · Hit' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-400">Intro Sound FX</span>
              <select
                value={introSlate.soundMode ?? 'freewheel-drop'}
                onChange={(e) =>
                  onUpdateIntroSlate({
                    soundMode: e.target.value as 'freewheel-drop' | 'freewheel-pure' | 'off',
                  })
                }
                className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1.5 text-[11px] font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="freewheel-drop">72T Freewheel Buzz + Drop Beat</option>
                <option value="freewheel-pure">Pure 72T Freewheel Hub</option>
                <option value="off">Silent</option>
              </select>
            </label>

            {/* Color Theme */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-medium text-slate-400">Color Theme</span>
              <div className="grid grid-cols-5 gap-1 rounded border border-white/[0.08] bg-[#111317] p-0.5">
                {(
                  [
                    { id: 'velong', lbl: 'Velong', cls: 'bg-[#E5731B] text-white' },
                    { id: 'midnight', lbl: 'Blue', cls: 'bg-sky-500 text-slate-950' },
                    { id: 'gold', lbl: 'Gold', cls: 'bg-amber-500 text-slate-950' },
                    { id: 'crimson', lbl: 'Red', cls: 'bg-rose-500 text-white' },
                    { id: 'emerald', lbl: 'Green', cls: 'bg-emerald-500 text-slate-950' },
                  ] as const
                ).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => onUpdateIntroSlate({ theme: th.id })}
                    className={`rounded py-1 text-[10px] font-semibold transition-colors ${
                      (introSlate.theme ?? 'velong') === th.id
                        ? th.cls
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {th.lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Headlines & Copy */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Ride Title</span>
                <input
                  value={introSlate.rideTitle}
                  onChange={(e) => onUpdateIntroSlate({ rideTitle: e.target.value })}
                  placeholder={ride.name.replace(/_/g, ' ')}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">
                  Date / Top Kicker Line
                </span>
                <input
                  value={introSlate.dateLabel}
                  onChange={(e) => onUpdateIntroSlate({ dateLabel: e.target.value })}
                  placeholder="SUNDAY FAST PACK · 06:15 ROLLOUT"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="block space-y-1">
                  <span className="text-[10px] font-medium text-slate-400">Route Badge</span>
                  <input
                    value={introSlate.routeLabel}
                    onChange={(e) => onUpdateIntroSlate({ routeLabel: e.target.value })}
                    placeholder="Auto Distance & Gain"
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-medium text-slate-400">Weather / Stat</span>
                  <input
                    value={introSlate.weatherLabel}
                    onChange={(e) => onUpdateIntroSlate({ weatherLabel: e.target.value })}
                    placeholder="24°C · Clear"
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="block space-y-1">
                  <span className="text-[10px] font-medium text-slate-400">Club / Brand Name</span>
                  <input
                    value={introSlate.brandName ?? ''}
                    onChange={(e) => onUpdateIntroSlate({ brandName: e.target.value })}
                    placeholder="VELONG COMMUNITY"
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-medium text-slate-400">Spin-Up Tagline</span>
                  <input
                    value={introSlate.hypeTagline ?? ''}
                    onChange={(e) => onUpdateIntroSlate({ hypeTagline: e.target.value })}
                    placeholder="72T FREEWHEEL ENGAGED"
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">
                  Custom Footer Note (blank = auto distance &amp; gain)
                </span>
                <input
                  value={introSlate.footerText ?? ''}
                  onChange={(e) => onUpdateIntroSlate({ footerText: e.target.value })}
                  placeholder="VELONG COMMUNITY · 100 KM"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </label>
            </div>

            {/* Interactive Peloton Roster Roll-Call Editor */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-200">
                  Peloton Roster ({introSlate.roster.length}/12)
                </span>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={introSlate.showRoster !== false}
                    onChange={(e) => onUpdateIntroSlate({ showRoster: e.target.checked })}
                    className="h-3.5 w-3.5 accent-sky-500"
                  />
                  Show Roster
                </label>
              </div>

              {introSlate.showRoster !== false && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={introSlate.rosterTitle ?? ''}
                      onChange={(e) => onUpdateIntroSlate({ rosterTitle: e.target.value })}
                      placeholder="STARTING PELOTON"
                      title="Roster section header"
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[10.5px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <input
                      value={introSlate.leadRiderBadge ?? ''}
                      onChange={(e) => onUpdateIntroSlate({ leadRiderBadge: e.target.value })}
                      placeholder="LEAD (Badge #1)"
                      title="Badge shown on Rider #1 (leave blank for LEAD)"
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[10.5px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  {/* Quick Add Rider */}
                  <div className="flex gap-1.5">
                    <input
                      value={newRosterRider}
                      onChange={(e) => setNewRosterRider(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newRosterRider.trim()) {
                          e.preventDefault();
                          const additions = newRosterRider
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          onUpdateIntroSlate({
                            roster: [...introSlate.roster, ...additions].slice(0, 12),
                          });
                          setNewRosterRider('');
                        }
                      }}
                      placeholder="Add rider name (or comma list)..."
                      className="flex-1 rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!newRosterRider.trim() || introSlate.roster.length >= 12}
                      onClick={() => {
                        const additions = newRosterRider
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (additions.length === 0) return;
                        onUpdateIntroSlate({
                          roster: [...introSlate.roster, ...additions].slice(0, 12),
                        });
                        setNewRosterRider('');
                      }}
                      className="rounded border border-sky-500/50 bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/30 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Rider List with Make Lead & Delete */}
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                    {introSlate.roster.map((rName, idx) => (
                      <div
                        key={`${idx}-${rName}`}
                        className="flex items-center gap-1 rounded border border-white/[0.07] bg-[#14171D] px-2 py-1"
                      >
                        <span className="w-5 shrink-0 font-mono-tabular text-[10px] font-bold text-slate-500">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <input
                          value={rName}
                          onChange={(e) => {
                            const next = [...introSlate.roster];
                            next[idx] = e.target.value;
                            onUpdateIntroSlate({ roster: next });
                          }}
                          className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-slate-100 focus:outline-none"
                        />
                        {idx > 0 ? (
                          <button
                            type="button"
                            title="Move to #1 (Lead Rider)"
                            onClick={() => {
                              const next = [...introSlate.roster];
                              const [moved] = next.splice(idx, 1);
                              next.unshift(moved);
                              onUpdateIntroSlate({ roster: next });
                            }}
                            className="rounded px-1 py-0.5 text-[9px] font-semibold text-amber-300/80 hover:bg-amber-500/20 hover:text-amber-200"
                          >
                            Lead
                          </button>
                        ) : (
                          <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300">
                            #1
                          </span>
                        )}
                        <button
                          type="button"
                          title="Remove rider"
                          onClick={() =>
                            onUpdateIntroSlate({
                              roster: introSlate.roster.filter((_, i) => i !== idx),
                            })
                          }
                          className="rounded p-0.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Visual Elements & Background Photo */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Animated GPS Route Map</span>
                <input
                  type="checkbox"
                  checked={introSlate.showRouteMap !== false}
                  onChange={(e) => onUpdateIntroSlate({ showRouteMap: e.target.checked })}
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Club Crest Logo</span>
                <input
                  type="checkbox"
                  checked={introSlate.showVelongLogo !== false}
                  onChange={(e) => onUpdateIntroSlate({ showVelongLogo: e.target.checked })}
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Powered by FT Sponsor Plate</span>
                <input
                  type="checkbox"
                  checked={introSlate.showFtSponsor}
                  onChange={(e) => onUpdateIntroSlate({ showFtSponsor: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#288FD4]"
                />
              </label>

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => introBgInputRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded border border-white/15 bg-[#14171D] py-1.5 text-[11px] font-medium text-slate-200 hover:border-sky-400/50 hover:text-white transition-colors"
                >
                  <Upload className="h-3.5 w-3.5 text-sky-400" />
                  {introSlate.backgroundImageUrl ? 'Change Background Photo' : 'Add Background Photo'}
                </button>
                {introSlate.backgroundImageUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateIntroSlate({ backgroundImageUrl: null })}
                    title="Remove background photo"
                    className="rounded border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onJumpToIntroSlate('play')}
              className="flex w-full items-center justify-center gap-1.5 rounded bg-[#E5731B] py-2 text-xs font-semibold text-white hover:bg-[#D06212] transition-colors"
            >
              <Play className="h-3.5 w-3.5" />
              Play Intro Card + Freewheel Audio
            </button>
          </div>
        )}

        {/* ============== MOST VALUABLE RIDER (MVR) CARD EDITOR ============== */}
        {isMvrSelected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-2.5 py-2">
              <div>
                <div className="text-xs font-semibold text-slate-100">Show MVR Spotlight Card</div>
                <div className="text-[10px] text-slate-500">Plays right before the Outro</div>
              </div>
              <input
                type="checkbox"
                checked={mvr.enabled}
                onChange={(e) => onUpdateMvrCard({ enabled: e.target.checked })}
                className="h-4 w-4 accent-[#E5731B]"
              />
            </div>

            {/* Rider Headshot Portrait */}
            <div className="flex items-center gap-2.5 rounded-md border border-white/[0.08] bg-[#14171D] p-2.5">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#E5731B]/85 bg-[#0B1220]">
                {mvr.photoDataUrl ? (
                  <img
                    src={mvr.photoDataUrl}
                    alt={mvr.riderName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-hud text-sm font-bold text-[#FDBA74]">
                    {(mvr.riderName || 'MVR')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase())
                      .join('')}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => mvrPhotoInputRef.current?.click()}
                    className="flex items-center gap-1 rounded bg-[#2563EB] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <Upload className="h-3 w-3" />
                    {mvr.photoDataUrl ? 'Replace Photo' : 'Upload Headshot'}
                  </button>
                  {mvr.photoDataUrl && (
                    <button
                      onClick={() => onUpdateMvrCard({ photoDataUrl: null })}
                      className="rounded border border-white/10 px-1.5 py-1 text-[10px] text-slate-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="text-[10px] text-slate-500">Circular auto-cropped rider portrait</div>
              </div>
            </div>

            {/* Theme & Duration */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Card Theme</span>
                <span className="font-mono-tabular text-slate-200">{mvr.durationSec}s</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex flex-1 rounded bg-[#111317] p-0.5 border border-white/[0.08]">
                  {(
                    [
                      { id: 'velong', lbl: 'Velong' },
                      { id: 'gold', lbl: 'Gold' },
                      { id: 'ft-sponsor', lbl: 'FT Care' },
                    ] as const
                  ).map((th) => (
                    <button
                      key={th.id}
                      onClick={() => onUpdateMvrCard({ theme: th.id })}
                      className={`flex-1 rounded py-1 text-[10px] font-semibold transition-colors ${
                        mvr.theme === th.id
                          ? th.id === 'ft-sponsor'
                            ? 'bg-[#288FD4] text-white'
                            : th.id === 'gold'
                            ? 'bg-[#D97706] text-white'
                            : 'bg-[#E5731B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {th.lbl}
                    </button>
                  ))}
                </div>
                <select
                  value={mvr.durationSec}
                  onChange={(e) => onUpdateMvrCard({ durationSec: parseFloat(e.target.value) })}
                  className="rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-[11px] text-slate-100"
                >
                  {[2, 3, 4, 5, 6, 8, 10].map((s) => (
                    <option key={s} value={s}>
                      {s}s
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Identity & Copy */}
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Club Header</span>
                <input
                  value={mvr.clubLabel ?? 'VELONG COMMUNITY'}
                  onChange={(e) => onUpdateMvrCard({ clubLabel: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E5731B] focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Award Title</span>
                <input
                  value={mvr.awardTitle}
                  onChange={(e) => onUpdateMvrCard({ awardTitle: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E5731B] focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Rider Name</span>
                <input
                  value={mvr.riderName}
                  onChange={(e) => onUpdateMvrCard({ riderName: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-[#E5731B] focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Subtitle / Highlight</span>
                <input
                  value={mvr.subtitle}
                  onChange={(e) => onUpdateMvrCard({ subtitle: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#E5731B] focus:outline-none"
                />
              </label>
            </div>

            {/* 3 Editable Highlight Stat Tiles */}
            <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Spotlight Stats (3 Tiles)</span>
                <button
                  onClick={() => {
                    const imp = project.hud.units === 'imperial';
                    onUpdateMvrCard({
                      stat1Label: 'PEAK POWER',
                      stat1Value: `${Math.round(ride.summary.maxPowerW)} W`,
                      stat2Label: 'TOP SPEED',
                      stat2Value: imp
                        ? `${(ride.summary.maxSpeedKph * 0.621371).toFixed(1)} mph`
                        : `${ride.summary.maxSpeedKph.toFixed(1)} km/h`,
                      stat3Label: 'DISTANCE',
                      stat3Value: imp
                        ? `${(ride.summary.totalDistanceKm * 0.621371).toFixed(1)} mi`
                        : `${ride.summary.totalDistanceKm.toFixed(1)} km`,
                    });
                  }}
                  className="text-[10px] font-medium text-[#60A5FA] hover:text-white"
                >
                  Auto-Fill Ride Stats
                </button>
              </div>
              <div className="space-y-1.5">
                {[
                  { lk: 'stat1Label' as const, vk: 'stat1Value' as const, n: 1 },
                  { lk: 'stat2Label' as const, vk: 'stat2Value' as const, n: 2 },
                  { lk: 'stat3Label' as const, vk: 'stat3Value' as const, n: 3 },
                ].map((row) => (
                  <div key={row.n} className="grid grid-cols-2 gap-1.5">
                    <input
                      value={mvr[row.lk]}
                      onChange={(e) => onUpdateMvrCard({ [row.lk]: e.target.value })}
                      placeholder={`Stat ${row.n} Label`}
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[10px] uppercase text-slate-400 focus:border-[#E5731B] focus:outline-none"
                    />
                    <input
                      value={mvr[row.vk]}
                      onChange={(e) => onUpdateMvrCard({ [row.vk]: e.target.value })}
                      placeholder={`Value ${row.n}`}
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-[11px] font-semibold text-white focus:border-[#E5731B] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Footer & Sponsor Plate */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Show FT Cycle Care Logo Plate</span>
                <input
                  type="checkbox"
                  checked={mvr.showSponsorPlate !== false}
                  onChange={(e) => onUpdateMvrCard({ showSponsorPlate: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#288FD4]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Footer Tagline</span>
                <input
                  value={mvr.footerText ?? 'PRESENTED BY FT CYCLE CARE  ·  VELONG CLUB'}
                  onChange={(e) => onUpdateMvrCard({ footerText: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-[11px] text-slate-200 focus:border-[#E5731B] focus:outline-none"
                />
              </label>
            </div>

            <button
              onClick={onJumpToMvrCard}
              className="flex w-full items-center justify-center gap-1.5 rounded bg-[#E5731B] py-2 text-xs font-semibold text-white hover:bg-[#C86014] transition-colors"
            >
              <Play className="h-3.5 w-3.5" />
              Jump &amp; Preview MVR Card
            </button>
          </div>
        )}

        {/* ============== OUTRO SUMMARY CARD EDITOR ============== */}
        {isOutroSelected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-2.5 py-2">
              <div>
                <div className="text-xs font-semibold text-slate-100">Show Ride Summary Outro</div>
                <div className="text-[10px] text-slate-500">Animated route flyover &amp; final stats</div>
              </div>
              <input
                type="checkbox"
                checked={outro.enabled}
                onChange={(e) => onUpdateOutroCard({ enabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </div>

            {/* Theme & Duration */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Outro Theme &amp; Duration</span>
                <span className="font-mono-tabular text-emerald-300">{outro.durationSec}s</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex flex-1 rounded bg-[#111317] p-0.5 border border-white/[0.08]">
                  {(
                    [
                      { id: 'velong', lbl: 'Velong' },
                      { id: 'dark', lbl: 'Dark' },
                      { id: 'ft-sponsor', lbl: 'FT' },
                      { id: 'gold', lbl: 'Gold' },
                    ] as const
                  ).map((th) => (
                    <button
                      key={th.id}
                      onClick={() => onUpdateOutroCard({ theme: th.id })}
                      className={`flex-1 rounded py-1 text-[10px] font-semibold transition-colors ${
                        outro.theme === th.id
                          ? th.id === 'ft-sponsor'
                            ? 'bg-[#288FD4] text-white'
                            : th.id === 'gold'
                            ? 'bg-[#D97706] text-white'
                            : th.id === 'dark'
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#E5731B] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {th.lbl}
                    </button>
                  ))}
                </div>
                <select
                  value={outro.durationSec}
                  onChange={(e) =>
                    onUpdateOutroCard({ durationSec: parseFloat(e.target.value) })
                  }
                  className="rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-[11px] text-slate-100"
                >
                  {[2, 3, 4, 5, 6, 8, 10].map((s) => (
                    <option key={s} value={s}>
                      {s}s
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Headlines & Copy */}
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Top Kicker Label</span>
                <input
                  value={outro.kickerLabel}
                  onChange={(e) => onUpdateOutroCard({ kickerLabel: e.target.value })}
                  placeholder="RIDE SUMMARY"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">
                  Outro Headline (blank = ride title)
                </span>
                <input
                  value={outro.title}
                  onChange={(e) => onUpdateOutroCard({ title: e.target.value })}
                  placeholder={ride.name.replace(/_/g, ' ')}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">Subtitle / Ride Date</span>
                <input
                  value={outro.subtitle}
                  onChange={(e) => onUpdateOutroCard({ subtitle: e.target.value })}
                  placeholder="VELONG COMMUNITY · SUNDAY PELOTON"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            {/* Visual Elements Toggles */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Animated Route Flyover Map</span>
                <input
                  type="checkbox"
                  checked={outro.showRouteMap}
                  onChange={(e) => onUpdateOutroCard({ showRouteMap: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Powered by FT Cycle Care Badge</span>
                <input
                  type="checkbox"
                  checked={outro.showPoweredByBadge}
                  onChange={(e) => onUpdateOutroCard({ showPoweredByBadge: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#288FD4]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-medium text-slate-400">
                  Custom Footer Note (optional)
                </span>
                <input
                  value={outro.footerText}
                  onChange={(e) => onUpdateOutroCard({ footerText: e.target.value })}
                  placeholder="e.g. FOLLOW @VELONGCOMMUNITY"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            {/* 4 Editable Outro Stat Tiles (blank value = live animated ride count-up) */}
            <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Summary Stats (4 Tiles)</span>
                <button
                  onClick={() =>
                    onUpdateOutroCard({
                      stat1Label: 'DISTANCE',
                      stat1Value: '',
                      stat2Label: 'ELEVATION GAIN',
                      stat2Value: '',
                      stat3Label: 'AVG / MAX SPEED',
                      stat3Value: '',
                      stat4Label: 'AVG POWER',
                      stat4Value: '',
                    })
                  }
                  className="text-[10px] font-medium text-[#60A5FA] hover:text-white"
                  title="Leave values blank to auto-count live from your ride telemetry"
                >
                  Reset to Live Auto
                </button>
              </div>
              <p className="text-[10px] text-slate-500">
                Leave any value blank to use animated live ride stats, or type custom numbers.
              </p>
              <div className="space-y-1.5">
                {[
                  { lk: 'stat1Label' as const, vk: 'stat1Value' as const, ph: 'Auto Distance' },
                  { lk: 'stat2Label' as const, vk: 'stat2Value' as const, ph: 'Auto Gain' },
                  { lk: 'stat3Label' as const, vk: 'stat3Value' as const, ph: 'Auto Avg/Max Spd' },
                  { lk: 'stat4Label' as const, vk: 'stat4Value' as const, ph: 'Auto Avg Power' },
                ].map((row, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-1.5">
                    <input
                      value={outro[row.lk]}
                      onChange={(e) => onUpdateOutroCard({ [row.lk]: e.target.value })}
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[10px] uppercase text-slate-400 focus:border-emerald-500 focus:outline-none"
                    />
                    <input
                      value={outro[row.vk]}
                      onChange={(e) => onUpdateOutroCard({ [row.vk]: e.target.value })}
                      placeholder={row.ph}
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-[11px] font-semibold text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={onJumpToOutroCard}
              className="flex w-full items-center justify-center gap-1.5 rounded bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
            >
              <Play className="h-3.5 w-3.5" />
              Jump &amp; Preview Outro Card
            </button>
          </div>
        )}

        {/* ============== STACKED GRAPHIC IMAGE INSPECTOR ============== */}
        {selectedGraphic && (
          <div className="space-y-4">
            <div className="rounded-md border border-white/[0.08] bg-[#13161C] p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {selectedGraphic.name}
                </div>
                <div className="font-mono-tabular text-[10px] text-slate-400">
                  Layer #{selectedGraphic.lane + 1} · {selectedGraphic.startTimeSec.toFixed(1)}s –{' '}
                  {selectedGraphic.endTimeSec.toFixed(1)}s
                </div>
              </div>
              <button
                onClick={() => onDeleteGraphic(selectedGraphic.id)}
                className="rounded border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                title="Remove graphic layer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">Start (s)</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={selectedGraphic.startTimeSec}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, {
                      startTimeSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">End (s)</label>
                <input
                  type="number"
                  min={selectedGraphic.startTimeSec + 0.5}
                  step={0.5}
                  value={selectedGraphic.endTimeSec}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, {
                      endTimeSec: Math.max(
                        selectedGraphic.startTimeSec + 0.5,
                        Number(e.target.value) || selectedGraphic.endTimeSec
                      ),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Size (Width %)</span>
                  <span className="font-mono-tabular text-slate-200">{selectedGraphic.widthPct}%</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={100}
                  value={selectedGraphic.widthPct}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, { widthPct: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Horizontal X</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(selectedGraphic.x * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedGraphic.x * 100)}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, { x: Number(e.target.value) / 100 })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Vertical Y</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(selectedGraphic.y * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedGraphic.y * 100)}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, { y: Number(e.target.value) / 100 })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Opacity</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(selectedGraphic.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(selectedGraphic.opacity * 100)}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, { opacity: Number(e.target.value) / 100 })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Corner Radius</span>
                  <span className="font-mono-tabular text-slate-200">
                    {selectedGraphic.borderRadius}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={48}
                  value={selectedGraphic.borderRadius}
                  onChange={(e) =>
                    onUpdateGraphic(selectedGraphic.id, { borderRadius: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* ============== STACKED OVERLAY VIDEO LAYER INSPECTOR ============== */}
        {selectedOverlayVideo && (
          <div className="space-y-4">
            <div className="rounded-md border border-white/[0.08] bg-[#13161C] p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {selectedOverlayVideo.name}
                </div>
                <div className="font-mono-tabular text-[10px] text-slate-400">
                  Video Layer #{selectedOverlayVideo.lane + 1} ·{' '}
                  {selectedOverlayVideo.startTimeSec.toFixed(1)}s –{' '}
                  {selectedOverlayVideo.endTimeSec.toFixed(1)}s
                </div>
              </div>
              <button
                onClick={() => onDeleteOverlayVideo(selectedOverlayVideo.id)}
                className="rounded border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                title="Remove stacked video layer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick Placement Presets */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-medium text-slate-400">Quick Layout</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { label: 'Full Screen Cutaway', x: 0.5, y: 0.5, widthPct: 100, borderRadius: 0 },
                    { label: 'Top-Right PiP', x: 0.82, y: 0.22, widthPct: 28, borderRadius: 10 },
                    { label: 'Bottom-Right PiP', x: 0.82, y: 0.72, widthPct: 28, borderRadius: 10 },
                    { label: 'Top-Left PiP', x: 0.18, y: 0.22, widthPct: 28, borderRadius: 10 },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() =>
                      onUpdateOverlayVideo(selectedOverlayVideo.id, {
                        x: preset.x,
                        y: preset.y,
                        widthPct: preset.widthPct,
                        borderRadius: preset.borderRadius,
                      })
                    }
                    className="rounded border border-white/10 bg-[#1B2028] px-2 py-1.5 text-[10px] font-medium text-slate-200 hover:border-[#38BDF8]/60 hover:text-white"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">Start (s)</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={selectedOverlayVideo.startTimeSec}
                  onChange={(e) =>
                    onUpdateOverlayVideo(selectedOverlayVideo.id, {
                      startTimeSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">End (s)</label>
                <input
                  type="number"
                  min={selectedOverlayVideo.startTimeSec + 0.5}
                  step={0.5}
                  value={selectedOverlayVideo.endTimeSec}
                  onChange={(e) =>
                    onUpdateOverlayVideo(selectedOverlayVideo.id, {
                      endTimeSec: Math.max(
                        selectedOverlayVideo.startTimeSec + 0.5,
                        Number(e.target.value) || selectedOverlayVideo.endTimeSec
                      ),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Scale (Width %)</span>
                  <span className="font-mono-tabular text-slate-200">
                    {selectedOverlayVideo.widthPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={selectedOverlayVideo.widthPct}
                  onChange={(e) =>
                    onUpdateOverlayVideo(selectedOverlayVideo.id, {
                      widthPct: Number(e.target.value),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Position X / Y</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(selectedOverlayVideo.x * 100)}% ·{' '}
                    {Math.round(selectedOverlayVideo.y * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={Math.round(selectedOverlayVideo.x * 100)}
                    onChange={(e) =>
                      onUpdateOverlayVideo(selectedOverlayVideo.id, {
                        x: Number(e.target.value) / 100,
                      })
                    }
                    className="studio-slider w-full"
                  />
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={Math.round(selectedOverlayVideo.y * 100)}
                    onChange={(e) =>
                      onUpdateOverlayVideo(selectedOverlayVideo.id, {
                        y: Number(e.target.value) / 100,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Opacity</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(selectedOverlayVideo.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(selectedOverlayVideo.opacity * 100)}
                  onChange={(e) =>
                    onUpdateOverlayVideo(selectedOverlayVideo.id, {
                      opacity: Number(e.target.value) / 100,
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Clip Audio Volume</span>
                  <span className="font-mono-tabular text-slate-200">
                    {selectedOverlayVideo.muted
                      ? 'Muted'
                      : `${Math.round(selectedOverlayVideo.volume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selectedOverlayVideo.volume * 100)}
                  onChange={(e) =>
                    onUpdateOverlayVideo(selectedOverlayVideo.id, {
                      volume: Number(e.target.value) / 100,
                      muted: Number(e.target.value) === 0,
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={selectedOverlayVideo.mirrorHorizontal}
                    onChange={(e) =>
                      onUpdateOverlayVideo(selectedOverlayVideo.id, {
                        mirrorHorizontal: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 accent-[#2563EB]"
                  />
                  Mirror Flip
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={selectedOverlayVideo.muted}
                    onChange={(e) =>
                      onUpdateOverlayVideo(selectedOverlayVideo.id, { muted: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-[#2563EB]"
                  />
                  Mute Audio
                </label>
              </div>
            </div>
          </div>
        )}

        {/* ============== STACKED EXTRA AUDIO LAYER INSPECTOR ============== */}
        {selectedExtraAudio && (
          <div className="space-y-3.5">
            <div className="rounded-md border border-teal-500/30 bg-[#13161C] p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {selectedExtraAudio.name}
                </div>
                <div className="font-mono-tabular text-[10px] text-teal-300/90">
                  Track A{selectedExtraAudio.lane + 3} ·{' '}
                  {selectedExtraAudio.startTimeSec.toFixed(1)}s –{' '}
                  {selectedExtraAudio.endTimeSec.toFixed(1)}s
                </div>
              </div>
              <button
                onClick={() => onDeleteExtraAudio(selectedExtraAudio.id)}
                className="rounded border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                title="Remove audio file"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick Clip Actions */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const dur = Math.max(0.5, selectedExtraAudio.endTimeSec - selectedExtraAudio.startTimeSec);
                  const nextStart = Number(Math.max(0, playheadSec).toFixed(2));
                  onUpdateExtraAudio(selectedExtraAudio.id, {
                    startTimeSec: nextStart,
                    endTimeSec: Number((nextStart + dur).toFixed(2)),
                  });
                }}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-teal-400/50 hover:text-white"
                title="Move this audio clip to start at the current playhead"
              >
                <Clock className="h-3 w-3 text-teal-300" />
                To Head
              </button>
              <button
                type="button"
                onClick={() => onSplitExtraAudio?.(selectedExtraAudio.id)}
                disabled={
                  playheadSec <= selectedExtraAudio.startTimeSec + 0.25 ||
                  playheadSec >= selectedExtraAudio.endTimeSec - 0.25
                }
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-teal-400/50 hover:text-white disabled:opacity-40"
                title="Split this audio file into two clips at the playhead"
              >
                <Scissors className="h-3 w-3 text-amber-300" />
                Split
              </button>
              <button
                type="button"
                onClick={() => onDuplicateExtraAudio?.(selectedExtraAudio.id)}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-teal-400/50 hover:text-white"
                title="Duplicate this audio clip"
              >
                <Copy className="h-3 w-3 text-sky-300" />
                Copy
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">Start (s)</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={Number(selectedExtraAudio.startTimeSec.toFixed(2))}
                  onChange={(e) => {
                    const nextStart = Math.max(0, Number(e.target.value) || 0);
                    onUpdateExtraAudio(selectedExtraAudio.id, {
                      startTimeSec: nextStart,
                      endTimeSec: Math.max(nextStart + 0.5, selectedExtraAudio.endTimeSec),
                    });
                  }}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">End (s)</label>
                <input
                  type="number"
                  min={selectedExtraAudio.startTimeSec + 0.5}
                  step={0.5}
                  value={Number(selectedExtraAudio.endTimeSec.toFixed(2))}
                  onChange={(e) =>
                    onUpdateExtraAudio(selectedExtraAudio.id, {
                      endTimeSec: Math.max(
                        selectedExtraAudio.startTimeSec + 0.5,
                        Number(e.target.value) || selectedExtraAudio.endTimeSec
                      ),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">Offset (s)</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={Number((selectedExtraAudio.trimStartSec ?? 0).toFixed(2))}
                  onChange={(e) =>
                    onUpdateExtraAudio(selectedExtraAudio.id, {
                      trimStartSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <span className="text-slate-400">Clip Volume</span>
                <span className="font-mono-tabular text-slate-200">
                  {selectedExtraAudio.muted
                    ? 'Muted'
                    : `${Math.round(selectedExtraAudio.volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(selectedExtraAudio.volume * 100)}
                onChange={(e) =>
                  onUpdateExtraAudio(selectedExtraAudio.id, {
                    volume: Number(e.target.value) / 100,
                    muted: Number(e.target.value) === 0,
                  })
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Fade In (s)</span>
                <input
                  type="number"
                  step={0.2}
                  min={0}
                  max={10}
                  value={selectedExtraAudio.fadeInSec ?? 0.4}
                  onChange={(e) =>
                    onUpdateExtraAudio(selectedExtraAudio.id, {
                      fadeInSec: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Fade Out (s)</span>
                <input
                  type="number"
                  step={0.2}
                  min={0}
                  max={10}
                  value={selectedExtraAudio.fadeOutSec ?? 0.6}
                  onChange={(e) =>
                    onUpdateExtraAudio(selectedExtraAudio.id, {
                      fadeOutSec: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={selectedExtraAudio.muted}
                onChange={(e) =>
                  onUpdateExtraAudio(selectedExtraAudio.id, { muted: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#2563EB]"
              />
              Mute this audio clip
            </label>
          </div>
        )}

        {/* ============== MAIN MUSIC (A2) DURATION & VOLUME INSPECTOR ============== */}
        {isMusicSelected && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 rounded-md border border-cyan-500/30 bg-cyan-500/10 p-2.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {project.audio.musicName || 'No Music Track Loaded'}
                </div>
                <div className="mt-0.5 font-mono-tabular text-[10px] text-cyan-200">
                  Track A2 · {(project.audio.musicStartSec ?? 0).toFixed(1)}s –{' '}
                  {project.audio.musicEndSec !== undefined
                    ? `${project.audio.musicEndSec.toFixed(1)}s`
                    : 'End'}
                </div>
              </div>
              {project.audio.musicName && onDeleteMusic && (
                <button
                  type="button"
                  onClick={onDeleteMusic}
                  className="rounded border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                  title="Remove primary music track"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const curStart = project.audio.musicStartSec ?? 0;
                  const nextStart = Number(Math.max(0, playheadSec).toFixed(2));
                  const dur =
                    project.audio.musicEndSec !== undefined
                      ? Math.max(0.5, project.audio.musicEndSec - curStart)
                      : undefined;
                  onUpdateAudio({
                    musicStartSec: nextStart,
                    ...(dur !== undefined ? { musicEndSec: Number((nextStart + dur).toFixed(2)) } : {}),
                  });
                }}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white"
              >
                <Clock className="h-3 w-3 text-cyan-300" />
                Move to Playhead
              </button>
              <button
                type="button"
                onClick={() => onSplitMusic?.()}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white"
              >
                <Scissors className="h-3 w-3 text-amber-300" />
                Split at Playhead
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Start (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0}
                  value={Number((project.audio.musicStartSec ?? 0).toFixed(2))}
                  onChange={(e) => {
                    const nextStart = Math.max(0, parseFloat(e.target.value) || 0);
                    onUpdateAudio({ musicStartSec: nextStart });
                  }}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">End (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={(project.audio.musicStartSec ?? 0) + 0.5}
                  value={
                    project.audio.musicEndSec !== undefined
                      ? Number(project.audio.musicEndSec.toFixed(2))
                      : ''
                  }
                  placeholder="Full"
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onUpdateAudio({
                      musicEndSec: Number.isFinite(val)
                        ? Math.max((project.audio.musicStartSec ?? 0) + 0.5, val)
                        : undefined,
                    });
                  }}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Offset (s)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0}
                  value={Number((project.audio.musicTrimStartSec ?? 0).toFixed(2))}
                  onChange={(e) =>
                    onUpdateAudio({
                      musicTrimStartSec: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Music Bus Volume</span>
                <span className="font-mono-tabular text-slate-200">
                  {project.audio.a2Muted || project.audio.primaryMusicMuted
                    ? 'MUTED'
                    : `${Math.round(project.audio.a2Volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(project.audio.a2Volume * 100)}
                onChange={(e) =>
                  onUpdateAudio({
                    a2Volume: Number(e.target.value) / 100,
                    a2Muted: Number(e.target.value) === 0,
                  })
                }
                className="studio-slider w-full"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(project.audio.primaryMusicMuted)}
                onChange={(e) =>
                  onUpdateAudio({ primaryMusicMuted: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#2563EB]"
              />
              Mute only this music clip (keep other audio active)
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Fade In (s)</span>
                <input
                  type="number"
                  step={0.2}
                  min={0}
                  max={10}
                  value={project.audio.musicFadeInSec ?? 1.2}
                  onChange={(e) =>
                    onUpdateAudio({ musicFadeInSec: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Fade Out (s)</span>
                <input
                  type="number"
                  step={0.2}
                  min={0}
                  max={10}
                  value={project.audio.musicFadeOutSec ?? 2.0}
                  onChange={(e) =>
                    onUpdateAudio({ musicFadeOutSec: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono-tabular text-xs text-white"
                />
              </label>
            </div>

            <button
              onClick={() =>
                onUpdateAudio({
                  musicStartSec: 0,
                  musicEndSec: undefined,
                  musicTrimStartSec: 0,
                })
              }
              className="w-full rounded border border-white/10 bg-[#20242B] py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              Reset Music Duration to Full Timeline
            </button>
          </div>
        )}

        {/* ============== GLOBAL HUD, WIDGETS, SYNC & AUDIO INSPECTOR ============== */}
        {!selectedClip &&
          !selectedTransitionClip &&
          !selectedTracker &&
          !selectedText &&
          !selectedGraphic &&
          !selectedOverlayVideo &&
          !selectedExtraAudio &&
          !isMusicSelected &&
          !isIntroSelected &&
          !isMvrSelected &&
          !isOutroSelected && (
          <div className="space-y-5">
            {/* Quick Sequence Card Editors (Intro, MVR & Outro) */}
            <section className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => onJumpToIntroSlate('edit')}
                className="flex items-center justify-center gap-1 rounded-md border border-sky-500/50 bg-sky-500/15 px-1.5 py-1.5 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-600 hover:text-white transition-colors"
              >
                <Play className="h-3 w-3" />
                Edit Intro
              </button>
              <button
                onClick={onJumpToMvrCard}
                className="flex items-center justify-center gap-1 rounded-md border border-[#E5731B]/50 bg-[#E5731B]/15 px-1.5 py-1.5 text-[10.5px] font-semibold text-[#FDBA74] hover:bg-[#E5731B] hover:text-white transition-colors"
              >
                <Trophy className="h-3 w-3" />
                Edit MVR
              </button>
              <button
                onClick={onJumpToOutroCard}
                className="flex items-center justify-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-1.5 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-600 hover:text-white transition-colors"
              >
                <Sparkles className="h-3 w-3" />
                Edit Outro
              </button>
            </section>

            {/* Active Style Overview */}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-slate-100">
                  {activeCustomStyle
                    ? activeCustomStyle.name
                    : `#${activeStyle.id} ${activeStyle.name}`}
                </span>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {activeCustomStyle ? 'Custom Style' : activeStyle.pack}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                {activeCustomStyle ? activeCustomStyle.description : activeStyle.description}
              </p>

              {/* Accent Swatches */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-400">Accent</span>
                <div className="flex items-center gap-1.5">
                  {ACCENT_SWATCHES.map((c) => (
                    <button
                      key={c}
                      onClick={() => onUpdateHud({ accentColor: c })}
                      className={`h-4 w-4 rounded-full border transition-transform ${
                        project.hud.accentColor.toLowerCase() === c.toLowerCase()
                          ? 'border-white scale-115'
                          : 'border-white/20'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Units, Smoothing, Scale & Opacity */}
            <section className="space-y-3 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">Units</span>
                <div className="flex rounded-md bg-[#111317] p-0.5 border border-white/[0.08]">
                  <button
                    onClick={() => onUpdateHud({ units: 'metric' })}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                      project.hud.units === 'metric'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    km/h · m
                  </button>
                  <button
                    onClick={() => onUpdateHud({ units: 'imperial' })}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                      project.hud.units === 'imperial'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    mph · ft
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">Power / Data Smoothing</span>
                <div className="flex rounded-md bg-[#111317] p-0.5 border border-white/[0.08]">
                  {([1, 3, 5] as const).map((sec) => (
                    <button
                      key={sec}
                      onClick={() => onUpdateHud({ smoothingSec: sec })}
                      className={`rounded px-2 py-1 font-mono-tabular text-[11px] font-medium ${
                        project.hud.smoothingSec === sec
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">HUD Global Scale</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(project.hud.hudScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={project.hud.hudScale}
                  onChange={(e) => onUpdateHud({ hudScale: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">HUD Opacity</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(project.hud.hudOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={1}
                  step={0.05}
                  value={project.hud.hudOpacity}
                  onChange={(e) => onUpdateHud({ hudOpacity: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </section>

            {/* Quick Map Controls right in Inspector */}
            <section className="space-y-2.5 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Map Shape &amp; Opacity</span>
                <div className="flex rounded bg-[#111317] p-0.5 border border-white/[0.08]">
                  <button
                    onClick={() => onUpdateHud({ mapShape: 'square' })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                      project.hud.mapShape === 'square'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    Square
                  </button>
                  <button
                    onClick={() => onUpdateHud({ mapShape: 'round' })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                      project.hud.mapShape === 'round'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    Round
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Map Opacity</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(project.hud.mapOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={project.hud.mapOpacity}
                  onChange={(e) => onUpdateHud({ mapOpacity: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </section>

            {/* Individual Widget Toggles & Scale */}
            <section className="space-y-2 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Editable Gauges (Drag on Stage)
                </span>
                <button
                  onClick={onResetWidgets}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                  title="Reset widget positions"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
              <div className="space-y-1">
                {WIDGET_LABELS.map(({ key, label }) => {
                  const w = project.hud.widgets[key] ?? {
                    dx: 0,
                    dy: 0,
                    scale: 1,
                    visible: true,
                  };
                  const isSel = selectedWidgetKey === key;
                  return (
                    <div
                      key={key}
                      className={`rounded border px-2.5 py-1.5 ${
                        isSel
                          ? 'border-[#2563EB] bg-[#2563EB]/12'
                          : 'border-white/[0.07] bg-[#14171D]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200">{label}</span>
                        <button
                          onClick={() =>
                            onUpdateHud({
                              widgets: {
                                ...project.hud.widgets,
                                [key]: { ...w, visible: !w.visible },
                              },
                            })
                          }
                          className="text-slate-400 hover:text-white"
                        >
                          {w.visible ? (
                            <Eye className="h-3.5 w-3.5 text-[#38BDF8]" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-600" />
                          )}
                        </button>
                      </div>
                      {isSel && w.visible && (
                        <div className="mt-2 space-y-2 border-t border-white/[0.07] pt-1.5">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">Horizontal (X)</span>
                              <span className="font-mono-tabular text-slate-200">
                                {w.dx >= 0 ? '+' : ''}
                                {Math.round(w.dx * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.01}
                              value={w.dx}
                              onChange={(e) =>
                                onUpdateHud({
                                  widgets: {
                                    ...project.hud.widgets,
                                    [key]: { ...w, dx: parseFloat(e.target.value) },
                                  },
                                })
                              }
                              className="studio-slider w-full"
                            />
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">Vertical (Y)</span>
                              <span className="font-mono-tabular text-slate-200">
                                {w.dy >= 0 ? '+' : ''}
                                {Math.round(w.dy * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.01}
                              value={w.dy}
                              onChange={(e) =>
                                onUpdateHud({
                                  widgets: {
                                    ...project.hud.widgets,
                                    [key]: { ...w, dy: parseFloat(e.target.value) },
                                  },
                                })
                              }
                              className="studio-slider w-full"
                            />
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">Widget Scale</span>
                              <span className="font-mono-tabular text-slate-200">
                                {Math.round(w.scale * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.6}
                              max={1.6}
                              step={0.05}
                              value={w.scale}
                              onChange={(e) =>
                                onUpdateHud({
                                  widgets: {
                                    ...project.hud.widgets,
                                    [key]: { ...w, scale: parseFloat(e.target.value) },
                                  },
                                })
                              }
                              className="studio-slider w-full"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Telemetry Sync Offset + 1-Click Auto-Sync + Fine Frame Nudges + 2-Point Clock Drift */}
            <section className="space-y-2.5 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">Telemetry Sync &amp; Drift</span>
                <span className="font-mono-tabular text-[#F59E0B]">
                  {project.syncOffsetMs >= 0 ? '+' : ''}
                  {(project.syncOffsetMs / 1000).toFixed(2)}s
                </span>
              </div>
              {ride.sourceFormat === 'DEMO' ? (
                <div className="space-y-1.5 rounded border border-amber-500/40 bg-amber-500/10 p-2">
                  <div className="text-[11px] font-medium text-amber-200">
                    Demo Ride (Stelvio Pass · 75s) is active
                  </div>
                  <p className="text-[10px] leading-relaxed text-amber-200/80">
                    Load your real .FIT / .GPX file so every clip gets its own speed, power, and route position. Once loaded, it stays saved automatically.
                  </p>
                  {onImportTelemetryFile && (
                    <button
                      onClick={() => clipFitInputRef.current?.click()}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-400/50 bg-amber-500/20 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 transition-colors"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Load .FIT / .GPX File Now
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between rounded border border-white/[0.06] bg-[#111317] px-2 py-1 text-[10px] text-slate-400">
                  <span className="truncate font-medium text-slate-300">
                    {ride.sourceFormat}: {ride.name}
                  </span>
                  <span className="shrink-0 font-mono-tabular text-slate-400">
                    {ride.summary.totalDistanceKm} km
                  </span>
                </div>
              )}
              {onOpenRideSyncStudio && (
                <button
                  onClick={() => onOpenRideSyncStudio()}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-400/45 bg-amber-500/15 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25 transition-colors"
                >
                  <Compass className="h-3.5 w-3.5 text-amber-300" />
                  Open Visual Map &amp; FIT Sync Studio
                </button>
              )}
              <button
                onClick={onAutoSyncByClock}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/35 bg-emerald-500/12 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 transition-colors"
              >
                <Clock className="h-3.5 w-3.5" />
                Auto-Sync All Clips (GPS &amp; Clock)
              </button>
              <input
                type="range"
                min={-15000}
                max={15000}
                step={33}
                value={project.syncOffsetMs}
                onChange={(e) => onUpdateSyncOffset(parseInt(e.target.value, 10))}
                className="studio-slider w-full"
              />
              <div className="grid grid-cols-6 gap-1">
                {[
                  { d: -1000, lbl: '-1s' },
                  { d: -100, lbl: '-0.1' },
                  { d: -33, lbl: '-1f' },
                  { d: 33, lbl: '+1f' },
                  { d: 100, lbl: '+0.1' },
                  { d: 1000, lbl: '+1s' },
                ].map(({ d, lbl }) => (
                  <button
                    key={lbl}
                    onClick={() => onUpdateSyncOffset(project.syncOffsetMs + d)}
                    className="rounded border border-white/10 bg-[#14171D] py-1 font-mono-tabular text-[10px] text-slate-300 hover:border-white/25"
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* 2-Point Clock Drift Correction */}
              <div className="space-y-1.5 rounded border border-white/[0.07] bg-[#14171D] p-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1 font-medium text-slate-300">
                    <MapPin className="h-3 w-3 text-[#F59E0B]" />
                    2-Point Clock Drift Sync
                  </span>
                  {(project.driftPins?.pin1TimelineSec !== null ||
                    project.driftPins?.pin2TimelineSec !== null) && (
                    <button
                      onClick={onClearDriftPins}
                      className="text-[10px] text-slate-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => onSetDriftPin(1)}
                    className={`rounded border px-2 py-1 text-[10px] font-medium ${
                      project.driftPins?.pin1TimelineSec != null
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/10 bg-[#111317] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {project.driftPins?.pin1TimelineSec != null
                      ? `Pin 1 @ ${project.driftPins.pin1TimelineSec.toFixed(1)}s`
                      : 'Set Pin 1 (Start)'}
                  </button>
                  <button
                    onClick={() => onSetDriftPin(2)}
                    className={`rounded border px-2 py-1 text-[10px] font-medium ${
                      project.driftPins?.pin2TimelineSec != null
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/10 bg-[#111317] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {project.driftPins?.pin2TimelineSec != null
                      ? `Pin 2 @ ${project.driftPins.pin2TimelineSec.toFixed(1)}s`
                      : 'Set Pin 2 (End)'}
                  </button>
                </div>
              </div>

              {/* Custom Lap Marker Placement */}
              <div className="flex items-center justify-between gap-2 rounded border border-white/[0.07] bg-[#14171D] px-2.5 py-2">
                <button
                  onClick={onMarkLapAtPlayhead}
                  className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 hover:text-emerald-200"
                >
                  <Flag className="h-3 w-3" />
                  Mark Lap @ {playheadSec.toFixed(1)}s
                </button>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="font-mono-tabular text-slate-400">
                    {project.customLapMarkersSec?.length ?? 0} splits
                  </span>
                  {(project.customLapMarkersSec?.length ?? 0) > 0 && (
                    <button
                      onClick={onClearCustomLaps}
                      className="text-slate-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Climb / Sprint Segment Chaser Zones */}
            <section className="space-y-2 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Climb &amp; Sprint Segments ({project.segments?.length ?? 0})
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onAddSegment('climb')}
                  className="flex items-center justify-center gap-1 rounded border border-amber-500/35 bg-amber-500/12 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
                >
                  <Mountain className="h-3 w-3" /> + Climb @ {playheadSec.toFixed(0)}s
                </button>
                <button
                  onClick={() => onAddSegment('sprint')}
                  className="flex items-center justify-center gap-1 rounded border border-sky-500/35 bg-sky-500/12 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20"
                >
                  <Zap className="h-3 w-3" /> + Sprint @ {playheadSec.toFixed(0)}s
                </button>
              </div>
              {(project.segments ?? []).length > 0 && (
                <div className="space-y-1.5">
                  {(project.segments as SegmentZone[]).map((seg) => (
                    <div
                      key={seg.id}
                      className="space-y-1.5 rounded border border-white/[0.08] bg-[#14171D] p-2 text-[11px]"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={seg.name}
                          onChange={(e) => onUpdateSegment(seg.id, { name: e.target.value })}
                          className="min-w-0 flex-1 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-[11px] font-medium text-slate-100 focus:border-[#2563EB] focus:outline-none"
                        />
                        <button
                          onClick={() => onDeleteSegment(seg.id)}
                          className="text-slate-500 hover:text-rose-400"
                          title="Remove segment"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1 font-mono-tabular text-[10px]">
                        <label className="flex flex-col text-slate-500">
                          Start (s)
                          <input
                            type="number"
                            step={0.5}
                            min={0}
                            value={seg.startTimeSec}
                            onChange={(e) => {
                              const v = Math.max(0, parseFloat(e.target.value) || 0);
                              onUpdateSegment(seg.id, {
                                startTimeSec: v,
                                endTimeSec: Math.max(v + 1, seg.endTimeSec),
                              });
                            }}
                            className="mt-0.5 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-slate-200 focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col text-slate-500">
                          End (s)
                          <input
                            type="number"
                            step={0.5}
                            min={seg.startTimeSec + 0.5}
                            value={seg.endTimeSec}
                            onChange={(e) =>
                              onUpdateSegment(seg.id, {
                                endTimeSec: Math.max(
                                  seg.startTimeSec + 0.5,
                                  parseFloat(e.target.value) || seg.startTimeSec + 1
                                ),
                              })
                            }
                            className="mt-0.5 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-slate-200 focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col text-slate-500">
                          PR Goal (s)
                          <input
                            type="number"
                            step={0.5}
                            min={1}
                            value={seg.targetPrSec ?? 15}
                            onChange={(e) =>
                              onUpdateSegment(seg.id, {
                                targetPrSec: Math.max(1, parseFloat(e.target.value) || 1),
                              })
                            }
                            className="mt-0.5 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-emerald-300 focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* HUD Auto-Hide / Fade-Out Ranges (for talking-head intros / title cards) */}
            <section className="space-y-2 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  HUD Fade-Out Ranges ({project.hudFadeRanges?.length ?? 0})
                </span>
                <button
                  onClick={onAddHudFadeRange}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-white"
                >
                  <Plus className="h-3 w-3" /> Fade 4s @ {playheadSec.toFixed(0)}s
                </button>
              </div>
              {(project.hudFadeRanges ?? []).length === 0 ? (
                <p className="text-[10px] text-slate-500">
                  Smoothly hide telemetry during talking-head intros, title cards, or scenic B-roll.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(project.hudFadeRanges as HudFadeRange[]).map((fr) => (
                    <div
                      key={fr.id}
                      className="space-y-1.5 rounded border border-white/[0.08] bg-[#14171D] p-2 text-[11px]"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={fr.label}
                          onChange={(e) => onUpdateHudFadeRange(fr.id, { label: e.target.value })}
                          className="min-w-0 flex-1 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-[11px] font-medium text-slate-100 focus:border-[#2563EB] focus:outline-none"
                        />
                        <button
                          onClick={() => onDeleteHudFadeRange(fr.id)}
                          className="text-slate-500 hover:text-rose-400"
                          title="Remove HUD fade range"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1 font-mono-tabular text-[10px]">
                        <label className="flex flex-col text-slate-500">
                          Start (s)
                          <input
                            type="number"
                            step={0.5}
                            min={0}
                            value={fr.startTimeSec}
                            onChange={(e) => {
                              const v = Math.max(0, parseFloat(e.target.value) || 0);
                              onUpdateHudFadeRange(fr.id, {
                                startTimeSec: v,
                                endTimeSec: Math.max(v + 0.5, fr.endTimeSec),
                              });
                            }}
                            className="mt-0.5 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-slate-200 focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col text-slate-500">
                          End (s)
                          <input
                            type="number"
                            step={0.5}
                            min={fr.startTimeSec + 0.5}
                            value={fr.endTimeSec}
                            onChange={(e) =>
                              onUpdateHudFadeRange(fr.id, {
                                endTimeSec: Math.max(
                                  fr.startTimeSec + 0.5,
                                  parseFloat(e.target.value) || fr.startTimeSec + 1
                                ),
                              })
                            }
                            className="mt-0.5 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-slate-200 focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col text-slate-500">
                          Fade (s)
                          <input
                            type="number"
                            step={0.1}
                            min={0.1}
                            max={2}
                            value={fr.fadeSec}
                            onChange={(e) =>
                              onUpdateHudFadeRange(fr.id, {
                                fadeSec: Math.max(0.1, Math.min(2, parseFloat(e.target.value) || 0.4)),
                              })
                            }
                            className="mt-0.5 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-rose-300 focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Audio, Wind Noise Reducer, Live VU Meter & Music Fade */}
            <section className="space-y-2.5 border-t border-white/[0.08] pt-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                <span className="flex items-center gap-1.5">
                  <Wind className="h-3.5 w-3.5 text-sky-400" />
                  Audio Mix &amp; Wind Filter
                </span>
                <span className="font-mono-tabular text-[10px] text-slate-400">
                  {audioLevel01 > 0.02
                    ? `${Math.max(-48, Math.round(20 * Math.log10(audioLevel01)))} dB`
                    : '-∞ dB'}
                </span>
              </div>

              {/* Live Segmented Stereo VU Peak Meter */}
              <div className="flex h-2.5 w-full items-center gap-[2px] rounded bg-[#111317] p-0.5">
                {Array.from({ length: 20 }).map((_, idx) => {
                  const thresh = (idx + 1) / 20;
                  const lit = audioLevel01 >= thresh;
                  const color =
                    idx >= 16 ? 'bg-rose-500' : idx >= 12 ? 'bg-amber-400' : 'bg-emerald-400';
                  return (
                    <span
                      key={idx}
                      className={`h-full flex-1 rounded-[1px] transition-opacity duration-75 ${
                        lit ? color : 'bg-white/[0.07]'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(['off', 'light', 'strong'] as WindNoiseLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => onUpdateAudio({ windNoiseReducer: lvl })}
                    className={`rounded border py-1.5 text-[11px] font-medium capitalize ${
                      project.audio.windNoiseReducer === lvl
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                        : 'border-white/10 bg-[#14171D] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-[11px]">
                  <span className="flex items-center gap-1 text-slate-400">
                    <Volume2 className="h-3 w-3" /> A1 Camera Audio
                  </span>
                  <span className="font-mono-tabular text-slate-300">
                    {Math.round(project.audio.a1Volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={project.audio.a1Volume}
                  onChange={(e) => onUpdateAudio({ a1Volume: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />

                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">A2 Music Volume</span>
                  <span className="font-mono-tabular text-slate-300">
                    {Math.round(project.audio.a2Volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={project.audio.a2Volume}
                  onChange={(e) => onUpdateAudio({ a2Volume: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />

                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="text-slate-400">Music Fade In / Out</span>
                  <div className="flex items-center gap-1">
                    {[0, 1.5, 3].map((sec) => {
                      const active = (project.audio.musicFadeOutSec ?? 2) === sec;
                      return (
                        <button
                          key={sec}
                          onClick={() =>
                            onUpdateAudio({
                              musicFadeInSec: sec > 0 ? Math.min(1.5, sec) : 0,
                              musicFadeOutSec: sec,
                            })
                          }
                          className={`rounded border px-1.5 py-0.5 font-mono-tabular text-[10px] ${
                            active
                              ? 'border-[#2563EB] bg-[#2563EB] text-white'
                              : 'border-white/10 bg-[#14171D] text-slate-400 hover:text-white'
                          }`}
                        >
                          {sec === 0 ? 'Off' : `${sec}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
