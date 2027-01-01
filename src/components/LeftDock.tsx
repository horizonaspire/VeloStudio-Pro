import React, { useMemo, useRef, useState } from 'react';
import {
  Film,
  FolderOpen,
  Layers,
  Map as MapIcon,
  Music,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Activity,
  Download,
  Flag,
  Camera,
  Clock,
  MapPin,
  Trophy,
  Wand2,
  Link2,
  Wrench,
  Loader2,
  Zap,
  Users,
  Megaphone,
  Play,
  Pause,
  Check,
  Copy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import JSZip from 'jszip';
import { HUD_STYLES, MAP_LAYERS } from '../data/hudCatalog';
import {
  WEEKEND_RIDE_MUSIC_PACK,
  type RoyaltyFreeTrack,
} from '../data/weekendRideMusic';
import {
  FT_BLUE,
  FT_GOLD,
  FT_LOGO_URL,
  VELONG_BLUE,
  VELONG_LOGO_URL,
  VELONG_ORANGE,
} from '../engine/mapRenderer';
import type { SavedCustomPreset } from '../engine/storage';
import { TransitionsBrowser } from './TransitionsBrowser';
import type {
  CustomHudStyleDefinition,
  GroupRiderEntry,
  HudConfig,
  HudStyleMeta,
  IntroSlateConfig,
  LocationWaypoint,
  MapLayerId,
  MediaBinItem,
  MostValuableRiderConfig,
  PipCorner,
  RearCamPipConfig,
  RideTelemetry,
  SponsorPopup,
  StudioProject,
  TransitionType,
} from '../types/studio';

export type LeftTab = 'media' | 'styles' | 'transitions' | 'maps' | 'projects';

interface LeftDockProps {
  activeTab: LeftTab;
  project: StudioProject;
  ride: RideTelemetry;
  ghostRide: RideTelemetry | null;
  savedProjects: StudioProject[];
  customPresets: SavedCustomPreset[];
  customStyles: CustomHudStyleDefinition[];
  lastAutosaveLabel: string;
  onRenameSession: (name: string) => void;
  onImportVideoFiles: (files: FileList) => void;
  onImportRearCamFile: (file: File) => void;
  onUpdateRearCam: (patch: Partial<RearCamPipConfig>) => void;
  onAutoSyncByClock: () => void;
  onImportTelemetryFile: (file: File, isGhost: boolean) => void;
  onImportMusicFile: (file: File) => void;
  onImportMusicFiles?: (files: FileList | File[]) => void;
  onLoadBundledMusic?: (track: RoyaltyFreeTrack) => void;
  onRemoveMusicTrack?: (target: 'primary' | string) => void;
  onToggleMusicTrackMute?: (target: 'primary' | string) => void;
  onJumpToHighlight: (rideTimeSec: number) => void;
  onBuildHighlightReel: () => void;
  onRelinkClipFile: (clipId: string, file: File) => void;
  onSelectStyle: (style: HudStyleMeta) => void;
  onSelectCustomStyle: (style: CustomHudStyleDefinition) => void;
  onOpenAddStyleModal: () => void;
  onDeleteCustomStyle: (id: string) => void;
  onExportCustomStyle: (style: CustomHudStyleDefinition) => void;
  onUpdateHud: (patch: Partial<HudConfig>) => void;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (preset: SavedCustomPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onSaveProject: () => void;
  onLoadProject: (proj: StudioProject) => void;
  onDeleteProject: (id: string) => void;
  onExportProjectJson: () => void;
  onImportProjectJson: (file: File) => void;
  onResetDemo: () => void;
  onOpenNewProjectWizard: () => void;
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
  playheadSec: number;
  introDurationSec?: number;
  onImportVideoUrl: (url: string) => void;
  importingVideoUrl?: boolean;
  onTranscodeClip: (clipId: string) => void;
  transcodingClipIds?: string[];
  clipStatusMap?: Record<string, { phase: 'uploading' | 'converting' | 'error'; message: string }>;
  onDetectBeats: (bpmOverride?: number) => void;
  detectingBeats?: boolean;
  onApplyBeatSync: (mode: 'snap-cuts' | 'speed-ramps') => void;
  onUpdateIntroSlate: (patch: Partial<IntroSlateConfig>) => void;
  onJumpToIntroSlate: (mode?: 'edit' | 'play' | 'act1' | 'act2' | 'act3') => void;
  onAddGroupRider: () => void;
  onUpdateGroupRider: (id: string, patch: Partial<GroupRiderEntry>) => void;
  onDeleteGroupRider: (id: string) => void;
  onImportGroupRiderTelemetry: (file: File) => void;
  onAddSponsorPopup: () => void;
  onUpdateSponsorPopup: (id: string, patch: Partial<SponsorPopup>) => void;
  onDeleteSponsorPopup: (id: string) => void;
  onAutoScheduleSponsorPopups: () => void;
  onUpdateMvrCard: (patch: Partial<MostValuableRiderConfig>) => void;
  onJumpToMvrCard: () => void;
  onJumpToOutroCard: () => void;
  mediaBin: MediaBinItem[];
  activeSourceBinId: string | null;
  onImportFilesToBin: (files: FileList | File[]) => void;
  onPreviewBinItem: (id: string) => void;
  onAddBinItemToTimeline: (item: MediaBinItem, mode: 'append' | 'insert-at-playhead') => void;
  onRemoveBinItem: (id: string) => void;
  onAddLocationWaypoint: (areaName?: string, subArea?: string) => void;
  onUpdateLocationWaypoint: (id: string, patch: Partial<LocationWaypoint>) => void;
  onDeleteLocationWaypoint: (id: string) => void;
  onJumpToTime: (sec: number) => void;
  onAutoDetectLocations: () => void;
  detectingLocations?: boolean;
}

const PACK_FILTERS: Array<'All' | 'Custom' | HudStyleMeta['pack']> = [
  'All',
  'FT Cycle Care Sponsor',
  'Wahoo & Garmin Units',
  'Velong Community',
  'Hyper Pro Telemetry',
  'Broadcast & Kinetic Lab',
  'Pro Peloton & Studio',
  'Custom',
  'Broadcast & Race',
  'Editorial & Minimal',
  'Bike Computers',
  'Viral Creator',
  'Social Story Pro',
];

function StyleMiniSchematic({ style, active }: { style: HudStyleMeta; active: boolean }) {
  const accent = style.defaultAccent;
  const light = style.lightSurface;
  const isRoundMap = style.defaultMapShape === 'round';
  const isVelong = Boolean(style.clubEdition);
  const isFtSponsor = Boolean(style.sponsorEdition);
  const isDeviceUnit = style.pack === 'Wahoo & Garmin Units';
  const isWahoo = isDeviceUnit && style.id >= 61 && style.id <= 65;

  return (
    <div
      className={`relative h-14 w-full overflow-hidden rounded border transition-colors ${
        active
          ? isFtSponsor
            ? 'border-[#288FD4]'
            : isVelong
            ? 'border-[#E5731B]'
            : 'border-[#2563EB]'
          : isFtSponsor
          ? 'border-[#288FD4]/45'
          : isVelong
          ? 'border-[#E5731B]/40'
          : 'border-white/[0.08]'
      }`}
      style={{
        background: isFtSponsor
          ? light
            ? 'linear-gradient(135deg, #FFFFFF 0%, #EEF6FC 60%, #E0EDF8 100%)'
            : 'linear-gradient(145deg, #0D1929 0%, #09111C 58%, #1C150C 100%)'
          : isVelong
          ? light
            ? 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 60%, #CBD5E1 100%)'
            : 'linear-gradient(145deg, #0E1A2E 0%, #0A101B 55%, #1A120C 100%)'
          : isDeviceUnit
          ? 'linear-gradient(155deg, #1E242E 0%, #10141A 60%, #090B0E 100%)'
          : 'linear-gradient(155deg, #1E293B 0%, #111827 55%, #0B0D10 100%)',
      }}
    >
      {/* Letterbox bars for #17 */}
      {style.letterbox && (
        <>
          <div className="absolute inset-x-0 top-0 h-2 bg-black" />
          <div className="absolute inset-x-0 bottom-0 h-3 bg-black" />
        </>
      )}

      {/* FT Cycle Care Sponsor top signature Blue->Gold stripe + white logo plate */}
      {isFtSponsor && (
        <>
          <div
            className="absolute inset-x-0 top-0 h-[2.5px]"
            style={{
              background: `linear-gradient(90deg, ${FT_BLUE} 0%, ${FT_BLUE} 60%, ${FT_GOLD} 61%, ${FT_GOLD} 100%)`,
            }}
          />
          <div className="absolute left-1.5 top-1.5 overflow-hidden rounded-[2px] bg-white px-1 py-0.5 shadow-xs">
            <img
              src={FT_LOGO_URL}
              alt="FT Cycle Care"
              className="h-3.5 w-auto max-w-[56px] scale-125 object-contain contrast-[1.35] saturate-[1.55] brightness-[0.94]"
            />
          </div>
        </>
      )}

      {/* Velong Community Special Edition top signature dual stripe + live logo */}
      {isVelong && (
        <>
          <div
            className="absolute inset-x-0 top-0 h-[2.5px]"
            style={{
              background: `linear-gradient(90deg, ${VELONG_ORANGE} 0%, ${VELONG_ORANGE} 52%, ${VELONG_BLUE} 53%, ${VELONG_BLUE} 100%)`,
            }}
          />
          <img
            src={VELONG_LOGO_URL}
            alt="Velong Community"
            className="absolute left-1.5 top-1.5 h-4 w-6 object-contain drop-shadow"
          />
        </>
      )}

      {/* Hardware Head-Unit Bezel Indicator for Wahoo / Garmin (#61-#70) */}
      {isDeviceUnit && (
        <div className="absolute left-1.5 top-1.5 flex items-center gap-1">
          <span
            className="rounded-[2px] px-1 py-[1px] font-mono-tabular text-[7px] font-bold tracking-wider uppercase"
            style={{
              backgroundColor: isWahoo ? 'rgba(56,189,248,0.18)' : 'rgba(59,130,246,0.22)',
              color: isWahoo ? '#7DD3FC' : '#93C5FD',
            }}
          >
            {isWahoo ? 'WAHOO' : 'GARMIN'}
          </span>
          {isWahoo && (
            <div className="flex gap-[1.5px]">
              <span className="h-1 w-1 rounded-full bg-emerald-400" />
              <span className="h-1 w-1 rounded-full bg-amber-400" />
              <span className="h-1 w-1 rounded-full bg-rose-400" />
            </div>
          )}
        </div>
      )}

      {/* Map preview shape */}
      <div
        className={`absolute right-1.5 top-1.5 h-5 w-5 border bg-emerald-900/50 ${
          isRoundMap ? 'rounded-full' : 'rounded-[3px]'
        }`}
        style={{
          borderColor: isVelong ? VELONG_ORANGE : 'rgba(255,255,255,0.25)',
          backgroundColor: isVelong ? '#0A101B' : undefined,
        }}
      >
        <div
          className="mx-auto mt-1.5 h-2 w-2 rounded-full"
          style={{ backgroundColor: isVelong ? VELONG_ORANGE : accent }}
        />
      </div>

      {/* Vertical climb rail for #24 */}
      {style.id === 24 && (
        <div
          className="absolute bottom-2 left-1.5 top-2 w-1 rounded-full"
          style={{
            background: 'linear-gradient(to top, #38BDF8, #22C55E, #F59E0B, #EF4444)',
          }}
        />
      )}

      {/* Animated-Cyclist Circular Radial Dial preview for Velong #76–#80 */}
      {style.id >= 76 && style.id <= 80 ? (
        <div className="absolute bottom-1 left-2 flex items-end gap-1.5">
          <div
            className="relative flex h-9 w-9 flex-col items-center justify-center rounded-full border-2 shadow"
            style={{
              backgroundColor: light ? 'rgba(248,250,252,0.94)' : 'rgba(13,18,27,0.86)',
              borderColor: style.id === 77 || style.id === 78 ? VELONG_ORANGE : VELONG_BLUE,
              boxShadow: `inset 0 0 0 1.5px ${
                style.id === 77 || style.id === 78 ? VELONG_BLUE : VELONG_ORANGE
              }`,
            }}
          >
            <svg viewBox="0 0 24 16" className="h-3.5 w-5" fill="none">
              <circle cx="5.5" cy="11.5" r="3" stroke={light ? '#0F172A' : '#FFFFFF'} strokeWidth="1.5" />
              <circle cx="18.5" cy="11.5" r="3" stroke={light ? '#0F172A' : '#FFFFFF'} strokeWidth="1.5" />
              <path
                d="M5.5 11.5 L11 11.5 L15 6.5 L9.5 6.5 Z M15 6.5 L18.5 11.5 M14 4.5 L16.8 4.5"
                stroke={light ? VELONG_BLUE : '#FFFFFF'}
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="15.5" cy="2.6" r="1.4" fill={VELONG_ORANGE} />
            </svg>
            <span
              className="font-hud text-[7.5px] font-extrabold leading-none"
              style={{ color: light ? '#0F172A' : '#FFFFFF' }}
            >
              34
            </span>
          </div>
          <div className="mb-0.5 flex flex-col gap-0.5 rounded-[3px] border border-white/15 bg-black/65 px-1.5 py-0.5">
            <span className="font-mono-tabular text-[6.5px] font-bold text-[#FDBA74] leading-none">
              204° W
            </span>
            <span className="font-mono-tabular text-[6.5px] font-bold text-sky-300 leading-none">
              ANIMATED
            </span>
          </div>
        </div>
      ) : style.id === 39 || style.id === 57 ? (
        <div className="absolute bottom-1.5 inset-x-2 flex items-center justify-center gap-1.5">
          <div
            className="flex h-6 w-6 items-center justify-center rounded-full border-2 bg-black/70 text-[7px] font-bold text-white"
            style={{ borderColor: style.id === 57 ? VELONG_ORANGE : accent }}
          >
            42
          </div>
          <div className="h-3.5 w-8 rounded-[2px] bg-black/70 border border-white/15" />
          <div
            className="flex h-6 w-6 items-center justify-center rounded-full border-2 bg-black/70 text-[7px] font-bold text-white"
            style={{ borderColor: style.id === 57 ? VELONG_BLUE : '#22C55E' }}
          >
            310
          </div>
        </div>
      ) : style.id === 36 ? (
        /* F1 Halo Curved Arc preview */
        <div className="absolute bottom-1 inset-x-2 h-6 rounded-t-full border-t-2 border-x border-white/20 bg-black/75 flex items-end justify-center pb-0.5">
          <span className="font-hud text-[10px] font-bold text-white leading-none">44.6</span>
        </div>
      ) : style.id === 38 || style.id === 58 ? (
        /* Slanted Carbon Attack Blade preview */
        <div
          className="absolute bottom-1.5 left-2 right-2 h-5 -skew-x-12 rounded-[2px] bg-black/80 border border-white/15 flex items-center justify-between px-2"
          style={{
            borderLeftWidth: '4px',
            borderLeftColor: style.id === 58 ? VELONG_ORANGE : accent,
          }}
        >
          <span className="font-hud text-[10px] font-bold text-white leading-none skew-x-12">
            46.2
          </span>
          <span
            className="h-1.5 w-6 skew-x-12"
            style={{ backgroundColor: style.id === 58 ? VELONG_BLUE : accent }}
          />
        </div>
      ) : style.id === 9 || style.id === 12 || style.id === 25 || style.id === 31 || style.id === 50 ? (
        /* Single Dial preview */
        <div className="absolute bottom-1.5 left-2 flex items-end gap-1.5">
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full border-2 bg-black/50 text-[8px] font-bold text-white"
            style={{ borderColor: accent }}
          >
            42
          </div>
          <div className="h-4 w-12 rounded-[3px] bg-black/55 border border-white/10" />
        </div>
      ) : style.id === 29 || style.id === 26 || style.id === 42 ? (
        /* Vertical tower preview for #26, #29, #42 */
        <div className="absolute bottom-1.5 left-1.5 top-1.5 w-10 rounded-[3px] border border-white/15 bg-black/75 p-1 flex flex-col justify-between">
          <span className="h-1 w-full rounded-[1px]" style={{ backgroundColor: accent }} />
          <span className="font-hud text-[9px] font-bold text-white leading-none">
            {style.id === 26 ? '4.8' : style.id === 42 ? '+9.4%' : '42.8'}
          </span>
          <span className="h-1 w-5 rounded-[1px] bg-white/30" />
        </div>
      ) : style.id === 35 || style.id === 41 ? (
        /* Multi-tile Bento / Matrix preview for #35 & #41 */
        <div className="absolute bottom-1.5 left-1.5 right-1.5 grid grid-cols-3 gap-1">
          <div className="h-5 rounded-[3px] bg-black/75 border border-white/15 px-1 flex items-center text-[8px] font-bold text-white">
            42.8
          </div>
          <div className="h-5 rounded-[3px] bg-black/75 border border-white/15 flex items-center justify-center gap-0.5">
            <span className="h-2 w-1 bg-white/30" />
            <span className="h-2.5 w-1" style={{ backgroundColor: accent }} />
            <span className="h-1.5 w-1 bg-white/30" />
          </div>
          <div className="h-5 rounded-[3px] bg-black/75 border border-white/15 flex items-end gap-0.5 p-0.5">
            <span className="h-1.5 flex-1 bg-emerald-400/70" />
            <span className="h-2.5 flex-1 bg-amber-400/80" />
            <span className="h-3 flex-1 bg-rose-400/80" />
          </div>
        </div>
      ) : (
        /* Lower bar / floating editorial preview */
        <div
          className={`absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between px-1.5 py-1 ${
            style.id === 6 || style.id === 16 || style.id === 18 || style.id === 21 || style.id === 54
              ? 'bg-transparent'
              : light
              ? 'rounded-[3px] bg-[#FAF6EF]/92 text-[#1C1917]'
              : style.id === 20 || style.id === 33 || style.id === 45
              ? 'rounded-full bg-black/70 border border-white/20'
              : 'rounded-[3px] bg-black/70 border border-white/10'
          }`}
        >
          <div className="flex items-baseline gap-1">
            <span
              className="font-hud text-xs font-bold leading-none"
              style={{ color: light ? '#0F172A' : '#FFFFFF' }}
            >
              42.8
            </span>
            <span className="text-[7px] font-semibold" style={{ color: accent }}>
              {isFtSponsor
                ? 'FT CARE'
                : isVelong
                ? 'VELONG'
                : isDeviceUnit
                ? isWahoo
                  ? 'ELEMNT'
                  : 'EDGE'
                : style.id === 27
                ? '52×14'
                : 'KM/H'}
            </span>
          </div>
          <div className="flex gap-1">
            <span
              className="h-1.5 w-3 rounded-[1px]"
              style={{ backgroundColor: isFtSponsor ? FT_BLUE : accent }}
            />
            <span
              className="h-1.5 w-2 rounded-[1px]"
              style={{
                backgroundColor: isFtSponsor
                  ? FT_GOLD
                  : isVelong
                  ? VELONG_BLUE
                  : 'rgba(255,255,255,0.30)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export const LeftDock: React.FC<LeftDockProps> = ({
  activeTab,
  project,
  ride,
  ghostRide,
  savedProjects,
  customPresets,
  customStyles,
  lastAutosaveLabel,
  onRenameSession,
  onImportVideoFiles,
  onImportRearCamFile,
  onUpdateRearCam,
  onAutoSyncByClock,
  onImportTelemetryFile,
  onImportMusicFile,
  onImportMusicFiles,
  onLoadBundledMusic,
  onRemoveMusicTrack,
  onToggleMusicTrackMute,
  onJumpToHighlight,
  onBuildHighlightReel,
  onRelinkClipFile,
  onSelectStyle,
  onSelectCustomStyle,
  onOpenAddStyleModal,
  onDeleteCustomStyle,
  onExportCustomStyle,
  onUpdateHud,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  onExportProjectJson,
  onImportProjectJson,
  onResetDemo,
  onOpenNewProjectWizard,
  selectedCutClipId,
  onApplyTransition,
  onApplyTransitionToAll,
  onSelectTransitionCut,
  onPreviewTransitionCut,
  onTransitionDragChange,
  playheadSec,
  introDurationSec = 0,
  onImportVideoUrl,
  importingVideoUrl = false,
  onTranscodeClip,
  transcodingClipIds = [],
  clipStatusMap = {},
  onDetectBeats,
  detectingBeats = false,
  onApplyBeatSync,
  onUpdateIntroSlate,
  onJumpToIntroSlate,
  onAddGroupRider,
  onUpdateGroupRider,
  onDeleteGroupRider,
  onImportGroupRiderTelemetry,
  onAddSponsorPopup,
  onUpdateSponsorPopup,
  onDeleteSponsorPopup,
  onAutoScheduleSponsorPopups,
  onUpdateMvrCard,
  onJumpToMvrCard,
  onJumpToOutroCard,
  mediaBin,
  activeSourceBinId,
  onImportFilesToBin,
  onPreviewBinItem,
  onAddBinItemToTimeline,
  onRemoveBinItem,
  onAddLocationWaypoint,
  onUpdateLocationWaypoint,
  onDeleteLocationWaypoint,
  onJumpToTime,
  onAutoDetectLocations,
  detectingLocations = false,
}) => {
  const [packFilter, setPackFilter] = useState<'All' | 'Custom' | HudStyleMeta['pack']>('All');
  const [presetName, setPresetName] = useState('');
  const [relinkTargetClipId, setRelinkTargetClipId] = useState<string | null>(null);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [sessionTitleDraft, setSessionTitleDraft] = useState(project.name);
  const [bpmDraft, setBpmDraft] = useState<string>(String(project.beatSync?.bpm ?? 124));
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const [copiedCreditId, setCopiedCreditId] = useState<string | null>(null);
  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(null);
  const [packDownloadStatus, setPackDownloadStatus] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  React.useEffect(() => {
    setSessionTitleDraft(project.name);
  }, [project.name]);

  React.useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    };
  }, []);

  const toggleTrackPreview = (track: RoyaltyFreeTrack) => {
    if (previewingTrackId === track.id) {
      previewAudioRef.current?.pause();
      setPreviewingTrackId(null);
      return;
    }
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.onended = () => setPreviewingTrackId(null);
    }
    previewAudioRef.current.pause();
    previewAudioRef.current.src = track.url;
    previewAudioRef.current.currentTime = 0;
    previewAudioRef.current.play().catch(() => {});
    setPreviewingTrackId(track.id);
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
  };

  const handleDownloadSingleTrack = async (track: RoyaltyFreeTrack) => {
    if (downloadingTrackId) return;
    setDownloadingTrackId(track.id);
    try {
      const res = await fetch(track.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      triggerBlobDownload(blob, track.fileName);
    } catch {
      const a = document.createElement('a');
      a.href = track.url;
      a.download = track.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloadingTrackId(null);
    }
  };

  const handleDownloadAllTracksZip = async () => {
    if (packDownloadStatus && packDownloadStatus.startsWith('Packing')) return;
    try {
      const zip = new JSZip();
      const folder = zip.folder('VeloStudio-Viral-Weekend-Ride-10-Pack');
      const total = WEEKEND_RIDE_MUSIC_PACK.length;
      const tracklistLines: string[] = [
        'VeloStudio Pro — Viral Weekend Ride Music Pack (10 Royalty-Free MP3s)',
        'License: Mixkit Stock Music Free License (https://mixkit.co/license/#musicFree)',
        'Safe for YouTube, Instagram Reels, TikTok, Strava & Commercial Edits — No Attribution Required.',
        '',
        'TRACKLIST:',
      ];

      for (let i = 0; i < total; i++) {
        const track = WEEKEND_RIDE_MUSIC_PACK[i];
        setPackDownloadStatus(`Packing ${i + 1}/${total}...`);
        const res = await fetch(track.url);
        if (!res.ok) throw new Error(`Failed to fetch ${track.title}`);
        const arrayBuf = await res.arrayBuffer();
        folder?.file(track.fileName, arrayBuf, { compression: 'STORE' });
        tracklistLines.push(
          `${String(i + 1).padStart(2, '0')}. ${track.title} (${track.genre} · ${track.bpm} BPM · ${track.durationLabel}) — ${track.vibe} | ${track.creditText}`
        );
      }

      folder?.file('README-TRACKLIST-AND-LICENSE.txt', tracklistLines.join('\n'));
      setPackDownloadStatus('Building ZIP...');
      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'STORE',
      });
      triggerBlobDownload(zipBlob, 'VeloStudio-Viral-Weekend-Ride-10-Pack.zip');
      setPackDownloadStatus('Saved 10 MP3s (.zip)!');
      window.setTimeout(() => setPackDownloadStatus(null), 3500);
    } catch {
      setPackDownloadStatus('Download failed — try individual MP3s');
      window.setTimeout(() => setPackDownloadStatus(null), 3500);
    }
  };

  const videoInputRef = useRef<HTMLInputElement>(null);
  const binVideoInputRef = useRef<HTMLInputElement>(null);
  const relinkInputRef = useRef<HTMLInputElement>(null);
  const rearCamInputRef = useRef<HTMLInputElement>(null);
  const fitInputRef = useRef<HTMLInputElement>(null);
  const ghostInputRef = useRef<HTMLInputElement>(null);
  const groupRiderFitInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const projectJsonRef = useRef<HTMLInputElement>(null);
  const mvrHeadshotInputRef = useRef<HTMLInputElement>(null);

  const filteredStyles = useMemo(() => {
    if (packFilter === 'Custom') return [];
    if (packFilter === 'All') return HUD_STYLES;
    return HUD_STYLES.filter((s) => s.pack === packFilter);
  }, [packFilter]);

  return (
    <aside className="flex h-full w-[304px] shrink-0 flex-col border-r border-white/[0.08] bg-[#181B20] select-none">
      {/* Hidden File Pickers */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportVideoFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={binVideoInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFilesToBin(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={relinkInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && relinkTargetClipId) onRelinkClipFile(relinkTargetClipId, f);
          setRelinkTargetClipId(null);
          e.target.value = '';
        }}
      />
      <input
        ref={rearCamInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportRearCamFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={fitInputRef}
        type="file"
        accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportTelemetryFile(f, false);
          e.target.value = '';
        }}
      />
      <input
        ref={ghostInputRef}
        type="file"
        accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportTelemetryFile(f, true);
          e.target.value = '';
        }}
      />
      <input
        ref={groupRiderFitInputRef}
        type="file"
        accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportGroupRiderTelemetry(f);
          e.target.value = '';
        }}
      />
      <input
        ref={musicInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 0) {
            if (onImportMusicFiles) {
              onImportMusicFiles(files);
            } else {
              Array.from(files).forEach((f) => onImportMusicFile(f));
            }
          }
          e.target.value = '';
        }}
      />
      <input
        ref={projectJsonRef}
        type="file"
        accept=".json,.velostudio.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportProjectJson(f);
          e.target.value = '';
        }}
      />
      <input
        ref={mvrHeadshotInputRef}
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

      {/* PANEL 1: MEDIA, TELEMETRY & AUTO-HIGHLIGHTS */}
      {activeTab === 'media' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
          <button
            onClick={onOpenNewProjectWizard}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E5731B]/50 bg-[#1B2028] px-3 py-2.5 text-left transition-colors hover:border-[#E5731B] hover:bg-[#222834]"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-[#E5731B] shrink-0" />
                New Ride Project &amp; Quick Mix
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                Preload FIT stats, climbs, Intro, MVR &amp; Outro — skip Demo
              </div>
            </div>
            <Plus className="h-4 w-4 shrink-0 text-[#E5731B]" />
          </button>

          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-slate-300">Import Ride Media</h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => videoInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-100 hover:border-[#2563EB] hover:bg-[#252A33] transition-colors whitespace-nowrap"
              >
                <Film className="h-3.5 w-3.5 text-[#3B82F6]" />
                Add Video
              </button>
              <button
                onClick={() => fitInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-100 hover:border-[#2563EB] hover:bg-[#252A33] transition-colors whitespace-nowrap"
              >
                <Activity className="h-3.5 w-3.5 text-[#F59E0B]" />
                FIT / GPX
              </button>
              <button
                onClick={() => ghostInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-white/25 hover:bg-[#252A33] transition-colors whitespace-nowrap"
              >
                <Flag className="h-3.5 w-3.5 text-emerald-400" />
                Ghost PR File
              </button>
              <button
                onClick={() => musicInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-white/25 hover:bg-[#252A33] transition-colors whitespace-nowrap"
                title="Select one or multiple MP3/WAV/M4A music files to add to Track A2+"
              >
                <Music className="h-3.5 w-3.5 text-sky-400" />
                + Music (Multi)
              </button>
              <button
                onClick={() => rearCamInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-[#F59E0B] hover:bg-[#252A33] transition-colors whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5 text-[#F59E0B]" />
                Rear Cam PiP
              </button>
              <button
                onClick={onAutoSyncByClock}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-emerald-300 hover:border-emerald-500/60 hover:bg-[#252A33] transition-colors whitespace-nowrap"
                title="Match MP4/MOV recording clock to .FIT/.GPX UTC timestamp"
              >
                <Clock className="h-3.5 w-3.5" />
                Auto-Sync
              </button>
            </div>
            {/* Import Video from Direct Link / Drive / Dropbox (auto-transcodes to H.264) */}
            <div className="space-y-1.5 rounded-md border border-white/[0.08] bg-[#14171D] p-2">
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-300">
                <span className="flex items-center gap-1">
                  <Link2 className="h-3 w-3 text-[#38BDF8]" />
                  Import Video Link (Auto H.264 Fix)
                </span>
                <span className="text-slate-500">MP4 · MOV · MKV · Drive</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && videoUrlInput.trim() && !importingVideoUrl) {
                      onImportVideoUrl(videoUrlInput.trim());
                      setVideoUrlInput('');
                    }
                  }}
                  placeholder="Paste video URL or Drive link..."
                  className="min-w-0 flex-1 rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  disabled={!videoUrlInput.trim() || importingVideoUrl}
                  onClick={() => {
                    if (!videoUrlInput.trim()) return;
                    onImportVideoUrl(videoUrlInput.trim());
                    setVideoUrlInput('');
                  }}
                  className="flex shrink-0 items-center gap-1 rounded bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45"
                >
                  {importingVideoUrl ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    'Load'
                  )}
                </button>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-400">
              Drag &amp; drop files anywhere on the window. Universal H.264 auto-transcoder fixes GoPro HEVC / 10-bit MOV / MKV / video links automatically. Also supports Garmin .FIT (Di2, L/R Power, Temp) &amp; Strava .GPX/.TCX.
            </p>
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* MEDIA BIN — SCRUB & PREVIEW CLIPS BEFORE ADDING TO TIMELINE */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Film className="h-3.5 w-3.5 text-[#38BDF8]" />
                Media Bin (Preview First)
              </h2>
              <button
                onClick={() => binVideoInputRef.current?.click()}
                className="flex items-center gap-1 rounded bg-[#2680EB] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#1D6FD1]"
                title="Load videos into Media Bin to scrub & trim before adding to the timeline"
              >
                <Upload className="h-2.5 w-2.5" />
                Load to Bin
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Drag any clip onto Track V1 below, or click Preview to scrub and mark In/Out points.
            </p>
            <div className="space-y-1.5">
              {mediaBin.map((item) => {
                const isActive = activeSourceBinId === item.id;
                const span = Math.max(0.1, item.outSec - item.inSec);
                return (
                  <div
                    key={item.id}
                    draggable={!item.transcoding}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'copy';
                      e.dataTransfer.setData('application/x-velostudio-bin-item', item.id);
                      e.dataTransfer.setData('text/plain', `bin:${item.id}`);
                    }}
                    title="Drag onto Timeline Track V1 or click Preview"
                    className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors ${
                      item.transcoding ? 'cursor-wait' : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isActive
                        ? 'border-[#38BDF8] bg-[#2680EB]/15'
                        : 'border-white/[0.07] bg-[#14171D] hover:border-white/20'
                    }`}
                  >
                    <button
                      onClick={() => onPreviewBinItem(item.id)}
                      className="min-w-0 flex-1 text-left"
                      title="Open in Source Monitor to scrub & preview"
                    >
                      <div className="truncate text-[11px] font-medium text-slate-100">
                        {item.name}
                      </div>
                      <div className="font-mono-tabular text-[9.5px] text-slate-400">
                        {item.transcoding
                          ? 'Converting to H.264...'
                          : `${span.toFixed(1)}s selected · ${item.durationSec.toFixed(1)}s total`}
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => onPreviewBinItem(item.id)}
                        className="flex items-center gap-0.5 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500 hover:text-white"
                        title="Scrub & preview this clip in Source Monitor"
                      >
                        <Play className="h-2.5 w-2.5" />
                        Preview
                      </button>
                      <button
                        disabled={item.transcoding}
                        onClick={() => onAddBinItemToTimeline(item, 'append')}
                        className="rounded bg-emerald-600/85 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                        title="Add marked clip to Track V1"
                      >
                        + V1
                      </button>
                      {item.sourceType === 'file' && (
                        <button
                          onClick={() => onRemoveBinItem(item.id)}
                          className="p-0.5 text-slate-500 hover:text-rose-400"
                          title="Remove from Media Bin"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* Active Telemetry Summary */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-300">Loaded Telemetry</h2>
              <span className="font-mono-tabular text-[11px] text-slate-400">
                {ride.sourceFormat} · {ride.samples.length} pts
              </span>
            </div>
            <div className="rounded-md border border-white/[0.08] bg-[#14171D] p-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  value={sessionTitleDraft}
                  onChange={(e) => setSessionTitleDraft(e.target.value)}
                  onBlur={() => {
                    if (sessionTitleDraft.trim() && sessionTitleDraft.trim() !== project.name) {
                      onRenameSession(sessionTitleDraft.trim());
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && sessionTitleDraft.trim()) {
                      onRenameSession(sessionTitleDraft.trim());
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="Edit ride session title..."
                  title="Edit your ride / session title (updates timeline, intro, outro & filename)"
                  className="min-w-0 flex-1 rounded border border-white/10 bg-[#111317] px-2 py-1 text-xs font-semibold text-slate-100 focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div className="mt-1 truncate text-[10px] text-slate-500">
                Source: {ride.name}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">Distance</span>
                  <span className="font-mono-tabular text-slate-100">
                    {project.hud.units === 'imperial'
                      ? `${(ride.summary.totalDistanceKm * 0.621).toFixed(2)} mi`
                      : `${ride.summary.totalDistanceKm.toFixed(2)} km`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Gain</span>
                  <span className="font-mono-tabular text-slate-100">
                    {project.hud.units === 'imperial'
                      ? `${Math.round(ride.summary.totalElevationGainM * 3.281)} ft`
                      : `${ride.summary.totalElevationGainM} m`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Max Spd</span>
                  <span className="font-mono-tabular text-slate-100">
                    {project.hud.units === 'imperial'
                      ? `${(ride.summary.maxSpeedKph * 0.621).toFixed(1)} mph`
                      : `${ride.summary.maxSpeedKph.toFixed(1)} km/h`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Avg / Max W</span>
                  <span className="font-mono-tabular text-slate-100">
                    {ride.summary.avgPowerW} / {ride.summary.maxPowerW}
                  </span>
                </div>
              </div>
              {ghostRide && (
                <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.07] pt-2 text-[11px] text-slate-400">
                  <span className="truncate">Ghost: {ghostRide.name}</span>
                  <span className="text-emerald-400 shrink-0 ml-2">Synced</span>
                </div>
              )}
            </div>
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* Auto-Highlight Finder */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-300">Auto-Highlight Moments</h2>
              <span className="text-[11px] text-slate-500">Click to jump</span>
            </div>
            <div className="space-y-1">
              {ride.highlights.map((hl) => (
                <button
                  key={hl.id}
                  onClick={() => onJumpToHighlight(hl.rideTimeSec)}
                  className="flex w-full items-center justify-between rounded-md border border-transparent bg-[#14171D] px-2.5 py-2 text-left hover:border-white/15 hover:bg-[#1D2129] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200">{hl.label}</div>
                    <div className="font-mono-tabular text-[10px] text-slate-500">
                      @ {hl.rideTimeSec.toFixed(1)}s ride clock
                    </div>
                  </div>
                  <span
                    className="font-mono-tabular text-xs font-semibold shrink-0 ml-2"
                    style={{ color: hl.color }}
                  >
                    {hl.valueText}
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={onBuildHighlightReel}
              className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-md border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-2.5 py-2 text-xs font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 transition-colors"
              title="Automatically slice & stitch peak speed, power, and climb moments into a ready-to-post highlight edit"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
              1-Click Viral Highlight Reel
            </button>
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* Active Music Tracks on Timeline (Multi-Track Audio Manager) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Music className="h-3.5 w-3.5 text-teal-400" />
                Music Tracks on Timeline
              </h2>
              <button
                type="button"
                onClick={() => musicInputRef.current?.click()}
                className="flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors"
                title="Select one or multiple audio files to append to the timeline"
              >
                <Plus className="h-3 w-3" />
                Add Music Files
              </button>
            </div>
            {!project.audio.musicUrl && (project.extraAudioClips ?? []).length === 0 ? (
              <div className="rounded-md border border-dashed border-white/10 bg-[#14171D] px-2.5 py-2 text-[10.5px] text-slate-400">
                No music added yet. Click <span className="font-semibold text-sky-300">Add Music Files</span> to pick multiple MP3/WAV songs at once, or add tracks from the pack below.
              </div>
            ) : (
              <div className="space-y-1.5">
                {project.audio.musicUrl && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-teal-500/35 bg-[#14171D] px-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-teal-500/20 px-1 py-0.2 font-mono-tabular text-[9px] font-bold text-teal-300">
                          A2
                        </span>
                        <span className="truncate text-[11px] font-medium text-slate-100">
                          {project.audio.musicName ?? 'Primary Music'}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[9.5px] text-slate-400">
                        {(project.audio.musicStartSec ?? 0).toFixed(1)}s →{' '}
                        {project.audio.musicEndSec !== undefined
                          ? `${project.audio.musicEndSec.toFixed(1)}s`
                          : 'End'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleMusicTrackMute?.('primary')}
                        title={
                          project.audio.primaryMusicMuted || project.audio.a2Muted
                            ? 'Unmute Primary Music'
                            : 'Mute Primary Music'
                        }
                        className="rounded border border-white/10 bg-[#1D222B] p-1 text-slate-300 hover:border-white/25 hover:text-white"
                      >
                        {project.audio.primaryMusicMuted || project.audio.a2Muted ? (
                          <VolumeX className="h-3 w-3 text-rose-400" />
                        ) : (
                          <Volume2 className="h-3 w-3 text-teal-300" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveMusicTrack?.('primary')}
                        title="Remove primary music track"
                        className="rounded border border-white/10 bg-[#1D222B] p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
                {(project.extraAudioClips ?? []).map((ea, idx) => (
                  <div
                    key={ea.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-white/[0.08] bg-[#14171D] px-2 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-sky-500/20 px-1 py-0.2 font-mono-tabular text-[9px] font-bold text-sky-300">
                          A{ea.lane + 3}
                        </span>
                        <span className="truncate text-[11px] font-medium text-slate-100">
                          {ea.name || `Music Track ${idx + 2}`}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[9.5px] text-slate-400">
                        {ea.startTimeSec.toFixed(1)}s → {ea.endTimeSec.toFixed(1)}s ·{' '}
                        {Math.round(ea.volume * 100)}%
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleMusicTrackMute?.(ea.id)}
                        title={ea.muted ? 'Unmute track' : 'Mute track'}
                        className="rounded border border-white/10 bg-[#1D222B] p-1 text-slate-300 hover:border-white/25 hover:text-white"
                      >
                        {ea.muted ? (
                          <VolumeX className="h-3 w-3 text-rose-400" />
                        ) : (
                          <Volume2 className="h-3 w-3 text-sky-300" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveMusicTrack?.(ea.id)}
                        title="Remove music track"
                        className="rounded border border-white/10 bg-[#1D222B] p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
                <p className="text-[9.5px] text-slate-500">
                  Drag any music bar left/right on Track A2+ in the timeline to adjust timing or overlap tracks.
                </p>
              </div>
            )}
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* Viral Royalty-Free Weekend Ride Music Pack (10 MP3s — Local Download + Track A2) */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Music className="h-3.5 w-3.5 text-sky-400" />
                Viral Weekend Ride Pack
              </h2>
              <span className="font-mono-tabular text-[10px] text-emerald-400">
                {WEEKEND_RIDE_MUSIC_PACK.length} MP3s · Copyright-Safe
              </span>
            </div>

            <button
              type="button"
              onClick={handleDownloadAllTracksZip}
              disabled={Boolean(packDownloadStatus && (packDownloadStatus.startsWith('Packing') || packDownloadStatus.startsWith('Building')))}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-2 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-70 transition-colors"
            >
              {packDownloadStatus &&
              (packDownloadStatus.startsWith('Packing') ||
                packDownloadStatus.startsWith('Building')) ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-300" />
              ) : (
                <Download className="h-3.5 w-3.5 text-emerald-300" />
              )}
              {packDownloadStatus ?? `Download All ${WEEKEND_RIDE_MUSIC_PACK.length} MP3s to Computer (.zip)`}
            </button>

            <div className="space-y-1.5">
              {WEEKEND_RIDE_MUSIC_PACK.map((track, idx) => {
                const isPreviewing = previewingTrackId === track.id;
                const isOnTimeline =
                  project.audio.musicUrl === track.url ||
                  (project.extraAudioClips ?? []).some((ea) => ea.audioUrl === track.url);
                const hasAnyMusic =
                  Boolean(project.audio.musicUrl) || (project.extraAudioClips ?? []).length > 0;
                const isCopied = copiedCreditId === track.id;
                const isDownloadingOne = downloadingTrackId === track.id;
                return (
                  <div
                    key={track.id}
                    className={`rounded-md border p-2 transition-colors ${
                      isOnTimeline
                        ? 'border-sky-400/60 bg-sky-500/10'
                        : 'border-white/[0.08] bg-[#14171D] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleTrackPreview(track)}
                        title={isPreviewing ? 'Stop preview' : `Preview ${track.title}`}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          isPreviewing
                            ? 'border-sky-400 bg-sky-500 text-white'
                            : 'border-white/12 bg-[#1D222B] text-slate-200 hover:border-sky-400/60 hover:text-white'
                        }`}
                      >
                        {isPreviewing ? (
                          <Pause className="h-3 w-3" />
                        ) : (
                          <Play className="h-3 w-3 ml-0.5" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-semibold text-slate-100">
                            {idx + 1}. {track.title}
                          </span>
                          <span className="shrink-0 font-mono-tabular text-[9.5px] text-slate-400">
                            {track.genre} · {track.durationLabel}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          <span className="text-amber-300/90 font-medium">{track.vibe}</span> · {track.description}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (previewingTrackId === track.id) {
                            previewAudioRef.current?.pause();
                            setPreviewingTrackId(null);
                          }
                          onLoadBundledMusic?.(track);
                        }}
                        className={`flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors ${
                          isOnTimeline
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-sky-500/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                        }`}
                      >
                        {isOnTimeline ? (
                          <>
                            <Check className="h-3 w-3" />
                            On Timeline (+ Add Again)
                          </>
                        ) : hasAnyMusic ? (
                          <>
                            <Plus className="h-3 w-3" />
                            Append to Timeline
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            Add to Track A2
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleTrack(track)}
                        disabled={isDownloadingOne}
                        title={`Save ${track.fileName} to your computer`}
                        className="flex items-center gap-1 rounded border border-white/12 bg-[#1D222B] px-2 py-1 text-[10px] font-medium text-slate-200 hover:border-emerald-400/50 hover:text-white disabled:opacity-60 transition-colors"
                      >
                        {isDownloadingOne ? (
                          <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                        ) : (
                          <Download className="h-3 w-3 text-emerald-400" />
                        )}
                        Save MP3
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(track.creditText).catch(() => {});
                          setCopiedCreditId(track.id);
                          window.setTimeout(() => setCopiedCreditId(null), 1800);
                        }}
                        title="Copy license / track info"
                        className="flex items-center justify-center rounded border border-white/10 bg-[#1D222B] p-1 text-slate-400 hover:border-white/25 hover:text-slate-100 transition-colors"
                      >
                        {isCopied ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-[9.5px] text-slate-500">
              All 10 studio-mastered 256 kbps MP3s are royalty-free (Mixkit Free License — no attribution needed for YouTube, Reels &amp; TikTok).
            </p>
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* Beat-Synced Auto-Cuts & Speed Ramps */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Zap className="h-3.5 w-3.5 text-[#38BDF8]" />
                Beat-Synced Cuts &amp; Ramps
              </h2>
              <span className="font-mono-tabular text-[10px] text-sky-300">
                {project.beatSync?.bpm ?? 124} BPM · {project.beatSync?.beatTimesSec.length ?? 0} beats
              </span>
            </div>
            <div className="rounded-md border border-white/[0.08] bg-[#14171D] p-2.5 space-y-2">
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1 rounded border border-white/10 bg-[#111317] px-2 py-1">
                  <span className="text-[10px] text-slate-500">BPM</span>
                  <input
                    type="number"
                    min={60}
                    max={200}
                    value={bpmDraft}
                    onChange={(e) => setBpmDraft(e.target.value)}
                    className="w-11 bg-transparent text-right font-mono-tabular text-[11px] font-semibold text-slate-100 focus:outline-none"
                  />
                </div>
                <button
                  disabled={detectingBeats}
                  onClick={() => {
                    const parsed = parseInt(bpmDraft, 10);
                    onDetectBeats(
                      project.audio.musicUrl
                        ? undefined
                        : Number.isFinite(parsed)
                        ? parsed
                        : 124
                    );
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded border border-sky-500/35 bg-sky-500/15 px-2 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {detectingBeats ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Music className="h-3 w-3" />
                  )}
                  {project.audio.musicUrl ? 'Analyze Track A2' : 'Build BPM Grid'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onApplyBeatSync('snap-cuts')}
                  className="rounded border border-white/12 bg-[#20242B] px-2 py-1.5 text-[11px] font-semibold text-slate-100 hover:border-[#38BDF8] hover:text-white transition-colors"
                >
                  Snap Cuts to Beats
                </button>
                <button
                  onClick={() => onApplyBeatSync('speed-ramps')}
                  className="rounded border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-2 py-1.5 text-[11px] font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 transition-colors"
                >
                  Beat-Drop Ramps
                </button>
              </div>
              <p className="text-[10px] text-slate-500">
                Slices Track V1 on musical beat drops (cyan ticks &amp; gold diamonds on Track A2) while keeping telemetry locked.
              </p>
            </div>
          </section>

          <div className="border-t border-white/[0.07]" />

          {/* Clips in Sequence */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-300">
                Sequence Clips ({project.clips.length})
              </h2>
              <button
                onClick={() => videoInputRef.current?.click()}
                className="flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-white"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>
            <div className="space-y-1.5">
              {project.clips.map((c, idx) => {
                const statusEntry = clipStatusMap[c.id];
                const hasError = statusEntry?.phase === 'error';
                const isOffline = c.sourceType === 'file' && (!c.videoUrl || hasError);
                const isTranscoding = transcodingClipIds.includes(c.id);
                return (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs ${
                      isOffline
                        ? 'border-amber-500/50 bg-amber-500/10'
                        : isTranscoding
                        ? 'border-sky-500/45 bg-sky-500/10'
                        : 'border-white/[0.07] bg-[#14171D]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-200">
                        {idx + 1}. {c.name}
                      </div>
                      <div
                        className={`font-mono-tabular text-[10px] truncate ${
                          isOffline ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      >
                        {isTranscoding
                          ? statusEntry?.message || 'Converting to universal H.264 MP4...'
                          : isOffline
                          ? statusEntry?.message || 'Offline local file — click Relink'
                          : `${((c.trimEndSec - c.trimStartSec) / c.speedMultiplier).toFixed(1)}s · ${c.speedMultiplier}x · ${c.colorLook}`}
                      </div>
                    </div>
                    {c.sourceType === 'file' ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isTranscoding}
                          onClick={() => {
                            setRelinkTargetClipId(c.id);
                            relinkInputRef.current?.click();
                          }}
                          className={`flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold disabled:opacity-50 ${
                            isOffline
                              ? 'border-amber-400/70 bg-amber-500/25 text-amber-100 hover:bg-amber-500/40'
                              : 'border-white/15 bg-[#1B1F27] text-slate-200 hover:border-amber-400/50 hover:text-amber-200'
                          }`}
                          title="Re-select the original video file from your computer and re-convert it"
                        >
                          <Link2 className="h-3 w-3" />
                          Relink
                        </button>
                        {!isOffline && (
                          <button
                            type="button"
                            disabled={isTranscoding}
                            onClick={() => onTranscodeClip(c.id)}
                            className="flex shrink-0 items-center gap-1 rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                            title="Re-encode this video to universal H.264 MP4 if preview won't play"
                          >
                            {isTranscoding ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Wrench className="h-3 w-3" />
                            )}
                            {isTranscoding ? 'Fixing...' : 'Fix'}
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* PANEL 2: 25 ROAD CYCLING HUD STYLES + ADD MORE STYLES MENU */}
      {activeTab === 'styles' && (
        <div className="flex h-full flex-col">
          <div className="border-b border-white/[0.08] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-200 truncate">
                HUD Style Library ({HUD_STYLES.length + customStyles.length})
              </h2>
              <button
                onClick={onOpenAddStyleModal}
                className="flex shrink-0 items-center gap-1 rounded bg-[#2563EB] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                Add More Styles
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {PACK_FILTERS.map((pack) => {
                const isVelongPack = pack === 'Velong Community';
                const isFtPack = pack === 'FT Cycle Care Sponsor';
                const isDevicesPack = pack === 'Wahoo & Garmin Units';
                return (
                  <button
                    key={pack}
                    onClick={() => setPackFilter(pack)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      packFilter === pack
                        ? isFtPack
                          ? 'bg-[#288FD4] text-white'
                          : isVelongPack
                          ? 'bg-[#E5731B] text-white'
                          : isDevicesPack
                          ? 'bg-[#0284C7] text-white'
                          : 'bg-[#2563EB] text-white'
                        : isFtPack
                        ? 'bg-[#288FD4]/15 text-[#7DD3FC] border border-[#DE8B26]/45 hover:bg-[#288FD4]/25'
                        : isVelongPack
                        ? 'bg-[#E5731B]/15 text-[#FDBA74] border border-[#E5731B]/35 hover:bg-[#E5731B]/25'
                        : isDevicesPack
                        ? 'bg-sky-500/12 text-sky-300 border border-sky-500/30 hover:bg-sky-500/20'
                        : 'bg-[#14171D] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {pack === 'All'
                      ? `All (${HUD_STYLES.length + customStyles.length})`
                      : pack === 'FT Cycle Care Sponsor'
                      ? 'FT Sponsor (5)'
                      : pack === 'Wahoo & Garmin Units'
                      ? 'Wahoo & Garmin (10)'
                      : pack === 'Velong Community'
                      ? 'Velong Club (10)'
                      : pack === 'Hyper Pro Telemetry'
                      ? 'Hyper Pro (10)'
                      : pack === 'Broadcast & Kinetic Lab'
                      ? 'Kinetic Lab (10)'
                      : pack === 'Custom'
                      ? `Imported (${customStyles.length})`
                      : pack === 'Pro Peloton & Studio'
                      ? 'Pro Studio (10)'
                      : pack.replace(' & ', '/')}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {/* Custom Imported / User-Designed Styles */}
            {(packFilter === 'All' || packFilter === 'Custom') && (
              <div className="space-y-2">
                {customStyles.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {customStyles.map((cs) => {
                      const active = project.hud.customStyleId === cs.id;
                      const light = cs.surfaceTheme === 'frosted-light';
                      return (
                        <div
                          key={cs.id}
                          className={`group flex flex-col rounded-md border p-1.5 transition-colors ${
                            active
                              ? 'border-[#F59E0B] bg-[#F59E0B]/12'
                              : 'border-white/[0.08] bg-[#14171D] hover:border-white/25'
                          }`}
                        >
                          <button
                            onClick={() => onSelectCustomStyle(cs)}
                            className="text-left"
                          >
                            <div
                              className={`relative h-14 w-full overflow-hidden rounded border ${
                                active ? 'border-[#F59E0B]' : 'border-white/[0.08]'
                              }`}
                              style={{
                                background:
                                  cs.surfaceTheme === 'gradient-warm'
                                    ? `linear-gradient(135deg, ${cs.accentColor}55, #111827)`
                                    : 'linear-gradient(155deg, #1E293B 0%, #111827 55%, #0B0D10 100%)',
                              }}
                            >
                              <div
                                className={`absolute right-1.5 top-1.5 h-4 w-4 border border-white/25 bg-emerald-900/50 ${
                                  cs.mapShape === 'round' ? 'rounded-full' : 'rounded-[3px]'
                                }`}
                              />
                              <div
                                className={`absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between px-1.5 py-1 rounded-[3px] ${
                                  light ? 'bg-white/85' : 'bg-black/65'
                                }`}
                              >
                                <span
                                  className="font-hud text-xs font-bold leading-none"
                                  style={{ color: light ? '#0F172A' : '#FFFFFF' }}
                                >
                                  44.2
                                </span>
                                <span
                                  className="h-1.5 w-5 rounded-full"
                                  style={{ backgroundColor: cs.accentColor }}
                                />
                              </div>
                            </div>
                            <div className="mt-1.5 truncate text-[11px] font-semibold text-slate-100">
                              {cs.name}
                            </div>
                            <div className="truncate text-[10px] text-amber-300/80">
                              Custom · {cs.baseLayout}
                            </div>
                          </button>
                          <div className="mt-1 flex items-center justify-end gap-1.5 border-t border-white/[0.06] pt-1">
                            <button
                              onClick={() => onExportCustomStyle(cs)}
                              className="text-slate-500 hover:text-sky-300"
                              title="Export .velostyle.json"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => onDeleteCustomStyle(cs.id)}
                              className="text-slate-500 hover:text-rose-400"
                              title="Remove custom style"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : packFilter === 'Custom' ? (
                  <div className="rounded-md border border-dashed border-white/15 bg-[#14171D] p-4 text-center space-y-2.5">
                    <p className="text-xs text-slate-400">
                      Design custom HUD templates or import <code className="text-slate-200">.velostyle.json</code> files directly into your library.
                    </p>
                    <button
                      onClick={onOpenAddStyleModal}
                      className="inline-flex items-center gap-1.5 rounded bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Import or Design Style
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {/* 25 Built-In Road Cycling Styles */}
            {filteredStyles.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {filteredStyles.map((style) => {
                  const active = !project.hud.customStyleId && project.hud.styleId === style.id;
                  return (
                    <button
                      key={style.id}
                      onClick={() => onSelectStyle(style)}
                      className={`group flex flex-col rounded-md border p-1.5 text-left transition-colors ${
                        active
                          ? 'border-[#2563EB] bg-[#2563EB]/12'
                          : 'border-white/[0.07] bg-[#14171D] hover:border-white/20'
                      }`}
                    >
                      <StyleMiniSchematic style={style} active={active} />
                      <div className="mt-1.5 flex items-baseline justify-between gap-1">
                        <span className="truncate text-[11px] font-semibold text-slate-100">
                          {style.id}. {style.name}
                        </span>
                      </div>
                      <span className="truncate text-[10px] text-slate-400">
                        {style.inspiration}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Save & Apply Custom Presets */}
            <div className="mt-4 border-t border-white/[0.08] pt-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                Saved Custom Presets
              </div>
              <div className="flex gap-1.5">
                <input
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name..."
                  className="min-w-0 flex-1 rounded border border-white/10 bg-[#111317] px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  onClick={() => {
                    onSaveCustomPreset(presetName || `Road Preset #${project.hud.styleId}`);
                    setPresetName('');
                  }}
                  className="rounded bg-[#20242B] border border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:border-[#2563EB] whitespace-nowrap"
                >
                  Save
                </button>
              </div>
              {customPresets.length > 0 && (
                <div className="space-y-1">
                  {customPresets.map((pr) => (
                    <div
                      key={pr.id}
                      className="flex items-center justify-between rounded border border-white/[0.07] bg-[#14171D] px-2 py-1.5 text-xs"
                    >
                      <button
                        onClick={() => onApplyCustomPreset(pr)}
                        className="truncate text-left font-medium text-slate-200 hover:text-white"
                      >
                        {pr.name}
                      </button>
                      <button
                        onClick={() => onDeleteCustomPreset(pr.id)}
                        className="ml-2 text-slate-500 hover:text-rose-400"
                        title="Delete preset"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PANEL 2B: DRAG-AND-DROP CYCLING TRANSITIONS BROWSER */}
      {activeTab === 'transitions' && (
        <TransitionsBrowser
          project={project}
          selectedCutClipId={selectedCutClipId}
          onApplyTransition={onApplyTransition}
          onApplyTransitionToAll={onApplyTransitionToAll}
          onSelectTransitionCut={onSelectTransitionCut}
          onPreviewTransitionCut={onPreviewTransitionCut}
          onTransitionDragChange={onTransitionDragChange}
        />
      )}

      {/* PANEL 3: COLORED MAPS & PRO CYCLIST EXTRAS */}
      {activeTab === 'maps' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
          {/* 12 Full-Color Map Layers including Velong Community Special Edition */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <MapIcon className="h-3.5 w-3.5 text-[#3B82F6]" />
                Full-Color Map Layers ({MAP_LAYERS.length})
              </h2>
              <span className="text-[10px] text-slate-500">Key-Free · Cached</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {MAP_LAYERS.map((layer) => {
                const active = project.hud.mapLayer === layer.id;
                const isVelong = Boolean(layer.clubEdition);
                return (
                  <button
                    key={layer.id}
                    onClick={() => onUpdateHud({ mapLayer: layer.id as MapLayerId })}
                    className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                      isVelong ? 'col-span-2' : ''
                    } ${
                      active
                        ? isVelong
                          ? 'border-[#E5731B] bg-gradient-to-r from-[#E5731B]/20 via-[#0E1A2E] to-[#0C74BC]/25 text-white'
                          : 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                        : isVelong
                        ? 'border-[#E5731B]/40 bg-[#0D1420] text-slate-100 hover:border-[#E5731B]'
                        : 'border-white/[0.08] bg-[#14171D] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {isVelong ? (
                        <img
                          src={VELONG_LOGO_URL}
                          alt="Velong Community"
                          className="h-5 w-7 shrink-0 object-contain"
                        />
                      ) : (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/20"
                          style={{ backgroundColor: layer.bgColor }}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-semibold">{layer.name}</span>
                          {isVelong && (
                            <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider text-[#FDBA74]">
                              Special Ed.
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {layer.subtitle}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Map Shape, Opacity, Zoom & Trail Color */}
          <section className="space-y-3 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Map Frame Shape</span>
              <div className="flex rounded-md bg-[#111317] p-0.5 border border-white/[0.08]">
                <button
                  onClick={() => onUpdateHud({ mapShape: 'square' })}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    project.hud.mapShape === 'square'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Square
                </button>
                <button
                  onClick={() => onUpdateHud({ mapShape: 'round' })}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    project.hud.mapShape === 'round'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-slate-200'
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

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Map Zoom</span>
                <span className="font-mono-tabular text-slate-200">Z{project.hud.mapZoom}</span>
              </div>
              <input
                type="range"
                min={12}
                max={16}
                step={1}
                value={project.hud.mapZoom}
                onChange={(e) => onUpdateHud({ mapZoom: parseInt(e.target.value, 10) })}
                className="studio-slider w-full"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Camera Mode</span>
              <div className="flex rounded-md bg-[#111317] p-0.5 border border-white/[0.08]">
                {(['overview', 'follow'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => onUpdateHud({ mapCameraMode: mode })}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium capitalize ${
                      project.hud.mapCameraMode === mode
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Route Line Coloring</span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'grade', label: 'Climb Grade %' },
                  { id: 'speed', label: 'Speed Heat' },
                  { id: 'power', label: 'Power Zones' },
                  { id: 'solid', label: 'Solid Accent' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() =>
                      onUpdateHud({
                        routeColorMode: opt.id as HudConfig['routeColorMode'],
                      })
                    }
                    className={`rounded border px-2 py-1.5 text-[11px] font-medium ${
                      project.hud.routeColorMode === opt.id
                        ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                        : 'border-white/[0.08] bg-[#14171D] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* VELONG COMMUNITY BADASS INTRO SLATE — PLAYS AT 0s BEFORE RIDE FOOTAGE */}
          {project.introSlate && (
            <section className="space-y-2.5 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Play className="h-3.5 w-3.5 text-[#E5731B]" />
                  Velong Community Intro + Freewheel Audio
                </h2>
                <input
                  type="checkbox"
                  checked={project.introSlate.enabled}
                  onChange={(e) => onUpdateIntroSlate({ enabled: e.target.checked })}
                  className="h-4 w-4 accent-[#E5731B]"
                  title="Show animated Velong Community opening sequence before ride footage"
                />
              </div>
              <div className="space-y-2 rounded-md border border-white/[0.08] bg-[#14171D] p-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-0.5">
                    <span className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                      Intro Visual
                    </span>
                    <select
                      value={project.introSlate.style ?? 'velong-hype'}
                      onChange={(e) =>
                        onUpdateIntroSlate({
                          style: e.target.value as 'velong-hype' | 'peloton-classic',
                        })
                      }
                      className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-1 text-[11px] font-medium text-slate-200 focus:border-[#E5731B] focus:outline-none"
                    >
                      <option value="velong-hype">Velong 72T Hype</option>
                      <option value="peloton-classic">Classic Roll-Call</option>
                    </select>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                      Freewheel Audio
                    </span>
                    <select
                      value={project.introSlate.soundMode ?? 'freewheel-drop'}
                      onChange={(e) =>
                        onUpdateIntroSlate({
                          soundMode: e.target.value as
                            | 'freewheel-drop'
                            | 'freewheel-pure'
                            | 'off',
                        })
                      }
                      className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-1 text-[11px] font-medium text-slate-200 focus:border-[#E5731B] focus:outline-none"
                    >
                      <option value="freewheel-drop">72T Buzz + Drop Beat</option>
                      <option value="freewheel-pure">Pure 72T Freewheel</option>
                      <option value="off">Silent</option>
                    </select>
                  </div>
                </div>
                <input
                  value={project.introSlate.rideTitle}
                  onChange={(e) => onUpdateIntroSlate({ rideTitle: e.target.value })}
                  placeholder="Ride Title (e.g. VELONG SUNDAY FAST PACK)"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1.5 text-xs font-semibold text-slate-100 focus:border-[#2563EB] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={project.introSlate.dateLabel}
                    onChange={(e) => onUpdateIntroSlate({ dateLabel: e.target.value })}
                    placeholder="Date / Rollout"
                    className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 focus:border-[#2563EB] focus:outline-none"
                  />
                  <input
                    value={project.introSlate.weatherLabel}
                    onChange={(e) => onUpdateIntroSlate({ weatherLabel: e.target.value })}
                    placeholder="Weather"
                    className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <input
                  value={project.introSlate.routeLabel}
                  onChange={(e) => onUpdateIntroSlate({ routeLabel: e.target.value })}
                  placeholder="Route summary (e.g. Victoria Island -> Lekki Loop)"
                  className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 focus:border-[#2563EB] focus:outline-none"
                />
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-400">
                    Starting Peloton Roster (up to 12 riders, #1 = Lead)
                  </span>
                  <input
                    value={project.introSlate.roster.join(', ')}
                    onChange={(e) =>
                      onUpdateIntroSlate({
                        roster: e.target.value
                          .split(',')
                          .map((r) => r.trim())
                          .filter(Boolean)
                          .slice(0, 12),
                      })
                    }
                    placeholder="BALO, TUNDE, CHIDI, SOLA..."
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.introSlate.showFtSponsor}
                      onChange={(e) =>
                        onUpdateIntroSlate({ showFtSponsor: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-[#288FD4]"
                    />
                    FT Sponsor Plate
                  </label>
                  <select
                    value={project.introSlate.durationSec}
                    onChange={(e) =>
                      onUpdateIntroSlate({ durationSec: parseFloat(e.target.value) })
                    }
                    className="rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono-tabular text-[11px] text-slate-200"
                  >
                    <option value={4}>4s</option>
                    <option value={5}>5s</option>
                    <option value={6}>6s</option>
                    <option value={7}>7s · Hit</option>
                    <option value={8}>8s</option>
                    <option value={10}>10s</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => onJumpToIntroSlate('edit')}
                    className="flex items-center justify-center gap-1 rounded border border-sky-500/50 bg-sky-500/15 px-2 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-600 hover:text-white transition-colors"
                  >
                    Edit Intro Card
                  </button>
                  <button
                    onClick={() => onJumpToIntroSlate('play')}
                    className="flex items-center justify-center gap-1 rounded border border-[#E5731B]/70 bg-[#E5731B]/20 px-2 py-1.5 text-[11px] font-semibold text-[#FDBA74] hover:bg-[#E5731B] hover:text-white transition-colors"
                  >
                    <Play className="h-3 w-3" />
                    Play Intro
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* GROUP RIDE MULTI-RIDER LIVE LEADERBOARD */}
          <section className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Users className="h-3.5 w-3.5 text-[#E5731B]" />
                Group Ride Live Leaderboard
              </h2>
              <input
                type="checkbox"
                checked={project.hud.showLeaderboard !== false}
                onChange={(e) => onUpdateHud({ showLeaderboard: e.target.checked })}
                className="h-4 w-4 accent-[#E5731B]"
                title="Show live peloton rank, watts & gap widget on stage"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={onAddGroupRider}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#E5731B]"
              >
                <Plus className="h-3 w-3 text-[#E5731B]" />
                Add Rider
              </button>
              <button
                onClick={() => groupRiderFitInputRef.current?.click()}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[11px] font-medium text-sky-300 hover:border-sky-400"
                title="Import teammate .FIT/.GPX/.TCX file to compare live power & gaps"
              >
                <Upload className="h-3 w-3" />
                Teammate .FIT
              </button>
            </div>
            <div className="space-y-1.5">
              {(project.groupRiders ?? []).map((gr) => (
                <div
                  key={gr.id}
                  className="flex items-center gap-1.5 rounded border border-white/[0.08] bg-[#14171D] p-1.5 text-[11px]"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: gr.color }}
                  />
                  <input
                    value={gr.name}
                    onChange={(e) => onUpdateGroupRider(gr.id, { name: e.target.value })}
                    className="min-w-0 flex-1 rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-[11px] font-medium text-slate-100 focus:border-[#E5731B] focus:outline-none"
                  />
                  <input
                    value={gr.tag}
                    onChange={(e) => onUpdateGroupRider(gr.id, { tag: e.target.value })}
                    className="w-12 rounded border border-white/10 bg-[#111317] px-1 py-0.5 text-center font-mono-tabular text-[10px] text-slate-300"
                    title="Short tag (3-5 chars)"
                  />
                  <button
                    onClick={() => onDeleteGroupRider(gr.id)}
                    className="text-slate-500 hover:text-rose-400"
                    title="Remove rider from leaderboard"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* SPONSORED MID-ROLL LOWER-THIRD POPUPS (FT CYCLE CARE) */}
          <section className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Megaphone className="h-3.5 w-3.5 text-[#288FD4]" />
                Sponsor Mid-Roll Popups
              </h2>
              <input
                type="checkbox"
                checked={project.hud.showSponsorPopups !== false}
                onChange={(e) => onUpdateHud({ showSponsorPopups: e.target.checked })}
                className="h-4 w-4 accent-[#288FD4]"
                title="Show timed FT Cycle Care lower-third callouts"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={onAddSponsorPopup}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#288FD4]"
              >
                <Plus className="h-3 w-3 text-[#288FD4]" />
                Add @ {Math.max(0, playheadSec - introDurationSec).toFixed(1)}s
              </button>
              <button
                onClick={onAutoScheduleSponsorPopups}
                className="flex items-center justify-center gap-1 rounded border border-[#288FD4]/45 bg-[#288FD4]/15 px-2 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-[#288FD4]/25"
              >
                <Sparkles className="h-3 w-3" />
                Auto-Schedule
              </button>
            </div>
            <div className="space-y-1.5">
              {[...(project.sponsorPopups ?? [])]
                .sort((a, b) => a.timeSec - b.timeSec)
                .map((sp) => (
                  <div
                    key={sp.id}
                    className="space-y-1.5 rounded border border-white/[0.08] bg-[#14171D] p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        onClick={() => onJumpToTime(sp.timeSec + introDurationSec + 0.6)}
                        className="rounded bg-[#288FD4]/20 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-sky-300 hover:bg-[#288FD4] hover:text-white"
                      >
                        @ {sp.timeSec.toFixed(1)}s · {sp.durationSec}s
                      </button>
                      <button
                        onClick={() => onDeleteSponsorPopup(sp.id)}
                        className="text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <input
                      value={sp.headline}
                      onChange={(e) =>
                        onUpdateSponsorPopup(sp.id, { headline: e.target.value })
                      }
                      placeholder="Headline (e.g. POWERED BY FT CYCLE CARE)"
                      className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] font-semibold text-slate-100 focus:border-[#288FD4] focus:outline-none"
                    />
                    <input
                      value={sp.subline}
                      onChange={(e) =>
                        onUpdateSponsorPopup(sp.id, { subline: e.target.value })
                      }
                      placeholder="Subtitle (e.g. Official Drivetrain & Bike Fit Partner)"
                      className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[10px] text-slate-400 focus:border-[#288FD4] focus:outline-none"
                    />
                  </div>
                ))}
            </div>
          </section>

          {/* MOST VALUABLE RIDER (MVR) CARD — PLAYS RIGHT BEFORE OUTRO */}
          {project.mvrCard && (
            <section className="space-y-2.5 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Trophy className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Most Valuable Rider Card
                </h2>
                <input
                  type="checkbox"
                  checked={project.mvrCard.enabled}
                  onChange={(e) => onUpdateMvrCard({ enabled: e.target.checked })}
                  className="h-4 w-4 accent-[#E5731B]"
                  title="Show Most Valuable Rider card right before Outro"
                />
              </div>
              <p className="text-[10px] text-slate-500">
                Spotlight card shown right before the Ride Summary Outro on preview &amp; export.
              </p>

              <div className="space-y-2.5 rounded-md border border-white/[0.08] bg-[#14171D] p-2.5">
                {/* Rider Headshot Selector */}
                <div className="flex items-center gap-2.5">
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#E5731B]/80 bg-[#0B1220]">
                    {project.mvrCard.photoDataUrl ? (
                      <img
                        src={project.mvrCard.photoDataUrl}
                        alt={project.mvrCard.riderName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-hud text-sm font-bold text-[#FDBA74]">
                        {(project.mvrCard.riderName || 'MVR')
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
                        onClick={() => mvrHeadshotInputRef.current?.click()}
                        className="flex items-center gap-1 rounded bg-[#2563EB] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
                      >
                        <Upload className="h-3 w-3" />
                        {project.mvrCard.photoDataUrl ? 'Change Photo' : 'Upload Headshot'}
                      </button>
                      {project.mvrCard.photoDataUrl && (
                        <button
                          onClick={() => onUpdateMvrCard({ photoDataUrl: null })}
                          className="rounded border border-white/10 px-1.5 py-1 text-[10px] text-slate-400 hover:text-rose-300"
                          title="Remove headshot"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      JPG / PNG portrait — auto-cropped to circular badge
                    </div>
                  </div>
                </div>

                {/* Rider Name & Award Copy */}
                <div className="space-y-1.5">
                  <input
                    value={project.mvrCard.riderName}
                    onChange={(e) => onUpdateMvrCard({ riderName: e.target.value })}
                    placeholder="Rider Name..."
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1.5 text-xs font-semibold text-slate-100 placeholder:text-slate-500 focus:border-[#E5731B] focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={project.mvrCard.awardTitle}
                      onChange={(e) => onUpdateMvrCard({ awardTitle: e.target.value })}
                      placeholder="MOST VALUABLE RIDER"
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-[#E5731B] focus:outline-none"
                    />
                    <input
                      value={project.mvrCard.subtitle}
                      onChange={(e) => onUpdateMvrCard({ subtitle: e.target.value })}
                      placeholder="Club / Highlight Note"
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-[#E5731B] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Card Theme & Duration */}
                <div className="flex items-center justify-between gap-2">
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
                          project.mvrCard?.theme === th.id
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
                    value={project.mvrCard.durationSec}
                    onChange={(e) =>
                      onUpdateMvrCard({ durationSec: parseFloat(e.target.value) })
                    }
                    className="rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono-tabular text-[11px] text-slate-200"
                    title="MVR Card duration"
                  >
                    <option value={3}>3s</option>
                    <option value={4}>4s</option>
                    <option value={5}>5s</option>
                    <option value={6}>6s</option>
                  </select>
                </div>

                {/* 3 Editable Rider Highlight Stats */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>Spotlight Stats</span>
                    <button
                      onClick={() => {
                        const imp = project.hud.units === 'imperial';
                        onUpdateMvrCard({
                          stat1Label: 'MAX SPEED',
                          stat1Value: imp
                            ? `${(ride.summary.maxSpeedKph * 0.621371).toFixed(1)} mph`
                            : `${ride.summary.maxSpeedKph.toFixed(1)} km/h`,
                          stat2Label: 'PEAK POWER',
                          stat2Value: `${Math.round(ride.summary.maxPowerW)} W`,
                          stat3Label: 'DISTANCE',
                          stat3Value: imp
                            ? `${(ride.summary.totalDistanceKm * 0.621371).toFixed(1)} mi`
                            : `${ride.summary.totalDistanceKm.toFixed(1)} km`,
                        });
                      }}
                      className="text-[#60A5FA] hover:text-white font-medium"
                    >
                      Auto-Fill Ride Stats
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <div className="space-y-1">
                      <input
                        value={project.mvrCard.stat1Label}
                        onChange={(e) => onUpdateMvrCard({ stat1Label: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-[9px] uppercase text-slate-400"
                      />
                      <input
                        value={project.mvrCard.stat1Value}
                        onChange={(e) => onUpdateMvrCard({ stat1Value: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono-tabular text-[11px] font-semibold text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <input
                        value={project.mvrCard.stat2Label}
                        onChange={(e) => onUpdateMvrCard({ stat2Label: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-[9px] uppercase text-slate-400"
                      />
                      <input
                        value={project.mvrCard.stat2Value}
                        onChange={(e) => onUpdateMvrCard({ stat2Value: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono-tabular text-[11px] font-semibold text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <input
                        value={project.mvrCard.stat3Label}
                        onChange={(e) => onUpdateMvrCard({ stat3Label: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-0.5 text-[9px] uppercase text-slate-400"
                      />
                      <input
                        value={project.mvrCard.stat3Value}
                        onChange={(e) => onUpdateMvrCard({ stat3Value: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono-tabular text-[11px] font-semibold text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={onJumpToMvrCard}
                    className="flex items-center justify-center gap-1 rounded border border-[#E5731B]/60 bg-[#E5731B]/18 px-2 py-1.5 text-[11px] font-semibold text-[#FDBA74] hover:bg-[#E5731B] hover:text-white transition-colors"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Edit MVR Card
                  </button>
                  <button
                    onClick={onJumpToOutroCard}
                    className="flex items-center justify-center gap-1 rounded border border-emerald-500/55 bg-emerald-500/15 px-2 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600 hover:text-white transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Edit Outro
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* CURRENT PASSING LOCATION WIDGET (MAP FOOTER + FLOATING PIN) */}
          <section className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <MapPin className="h-3.5 w-3.5 text-[#E5731B]" />
                Current Location Waypoints
              </h2>
              <input
                type="checkbox"
                checked={project.hud.showLocationBadge !== false}
                onChange={(e) => onUpdateHud({ showLocationBadge: e.target.checked })}
                className="h-4 w-4 accent-[#2563EB]"
                title="Show active passing area on map and/or floating widget"
              />
            </div>

            <div className="flex rounded-md bg-[#111317] p-0.5 border border-white/[0.08]">
              {(
                [
                  { id: 'both', lbl: 'Map + Pin' },
                  { id: 'map-footer', lbl: 'Map Only' },
                  { id: 'widget', lbl: 'Pin Widget' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() =>
                    onUpdateHud({ locationDisplayMode: m.id, showLocationBadge: true })
                  }
                  className={`flex-1 rounded py-1 text-[10px] font-medium transition-colors ${
                    (project.hud.locationDisplayMode ?? 'both') === m.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => onAddLocationWaypoint()}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#E5731B] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3 w-3 text-[#E5731B]" />
                Add @ {Math.max(0, playheadSec - introDurationSec).toFixed(1)}s
              </button>
              <button
                onClick={onAutoDetectLocations}
                disabled={detectingLocations}
                className="flex items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] px-2 py-1.5 text-[11px] font-medium text-sky-300 hover:border-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap"
                title="Reverse-geocode GPS points along the route to auto-label passing areas"
              >
                <Wand2 className="h-3 w-3" />
                {detectingLocations ? 'Detecting...' : 'Auto-Detect GPS'}
              </button>
            </div>

            <div className="space-y-1.5">
              {[...(project.locationWaypoints ?? [])]
                .sort((a, b) => a.timeSec - b.timeSec)
                .map((wp) => (
                  <div
                    key={wp.id}
                    className="rounded-md border border-white/[0.08] bg-[#14171D] p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        onClick={() => onJumpToTime(wp.timeSec + introDurationSec)}
                        className="rounded bg-[#E5731B]/20 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#FDBA74] hover:bg-[#E5731B] hover:text-white transition-colors"
                        title="Jump playhead to this waypoint"
                      >
                        @ {wp.timeSec.toFixed(1)}s
                      </button>
                      <button
                        onClick={() => onDeleteLocationWaypoint(wp.id)}
                        className="text-slate-500 hover:text-rose-400"
                        title="Remove location waypoint"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <input
                      value={wp.areaName}
                      onChange={(e) =>
                        onUpdateLocationWaypoint(wp.id, { areaName: e.target.value })
                      }
                      placeholder="Area / Landmark Name..."
                      className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] font-medium text-slate-100 focus:border-[#E5731B] focus:outline-none"
                    />
                    <input
                      value={wp.subArea ?? ''}
                      onChange={(e) =>
                        onUpdateLocationWaypoint(wp.id, { subArea: e.target.value })
                      }
                      placeholder="Optional subtitle (e.g. Km 5.2 · 1,240m)"
                      className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-[10px] text-slate-400 focus:border-[#E5731B] focus:outline-none"
                    />
                  </div>
                ))}
            </div>
          </section>

          {/* Privacy Zone & Pro Road Cyclist Features */}
          <section className="space-y-3 border-t border-white/[0.08] pt-4">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Layers className="h-3.5 w-3.5 text-[#F59E0B]" />
              Pro Road Cycling &amp; Privacy
            </h2>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Home Privacy Zone Mask</span>
                <span className="font-mono-tabular text-slate-200">
                  {project.hud.privacyZoneMeters} m
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2000}
                step={100}
                value={project.hud.privacyZoneMeters}
                onChange={(e) =>
                  onUpdateHud({ privacyZoneMeters: parseInt(e.target.value, 10) })
                }
                className="studio-slider w-full"
              />
              <p className="text-[10px] text-slate-500">
                Hides GPS route start/finish and coordinates near home before posting publicly.
              </p>
            </div>

            {/* Rear-Cam Picture-in-Picture (PiP) Controls */}
            {project.rearCam && (
              <div className="space-y-2.5 rounded-md border border-white/[0.08] bg-[#14171D] p-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Camera className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Multi-Cam Rear PiP
                  </div>
                  <input
                    type="checkbox"
                    checked={project.rearCam.enabled}
                    onChange={(e) => onUpdateRearCam({ enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                </div>
                {project.rearCam.enabled && (
                  <div className="space-y-2 pt-1 border-t border-white/[0.07]">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span className="truncate">{project.rearCam.name}</span>
                      <button
                        onClick={() => rearCamInputRef.current?.click()}
                        className="shrink-0 text-[#60A5FA] hover:text-white font-medium"
                      >
                        Load Video
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'top-left', lbl: 'Top L' },
                          { id: 'top-right', lbl: 'Top R' },
                          { id: 'bottom-left', lbl: 'Bot L' },
                          { id: 'bottom-right', lbl: 'Bot R' },
                        ] as { id: PipCorner; lbl: string }[]
                      ).map((c) => (
                        <button
                          key={c.id}
                          onClick={() => onUpdateRearCam({ corner: c.id })}
                          className={`rounded border py-1 text-[10px] font-medium ${
                            project.rearCam?.corner === c.id
                              ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                              : 'border-white/10 bg-[#111317] text-slate-400'
                          }`}
                        >
                          {c.lbl}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">PiP Size</span>
                        <span className="font-mono-tabular text-slate-200">
                          {project.rearCam.sizePct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={16}
                        max={36}
                        step={2}
                        value={project.rearCam.sizePct}
                        onChange={(e) =>
                          onUpdateRearCam({ sizePct: parseInt(e.target.value, 10) })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Rear Cam Sync</span>
                        <span className="font-mono-tabular text-[#F59E0B]">
                          {(project.rearCam.syncOffsetMs / 1000).toFixed(2)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-10000}
                        max={10000}
                        step={100}
                        value={project.rearCam.syncOffsetMs}
                        onChange={(e) =>
                          onUpdateRearCam({ syncOffsetMs: parseInt(e.target.value, 10) })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.rearCam.mirrorHorizontal}
                          onChange={(e) =>
                            onUpdateRearCam({ mirrorHorizontal: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-[#2563EB]"
                        />
                        Mirror Horizontally
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              {[
                {
                  key: 'cleanSensorGlitches' as const,
                  label: 'Clean GPS Spikes & Sensor Dropouts',
                  desc: 'Median filter removes 0W/0bpm glitches & tunnel spikes',
                },
                {
                  key: 'showSegmentBanner' as const,
                  label: 'Climb / Sprint Segment Chaser',
                  desc: 'Strava-style live countdown banner + PR delta',
                },
                {
                  key: 'showWkg' as const,
                  label: 'Live W/kg Efficiency Readout',
                  desc: 'Calculated from live power & rider weight',
                },
                {
                  key: 'showGearIndicator' as const,
                  label: 'Shimano Di2 / SRAM AXS Gears',
                  desc: 'Live 12-speed cassette diagram & chainring ratio',
                },
                {
                  key: 'showPowerBalance' as const,
                  label: 'L/R Power Balance (49/51)',
                  desc: 'Dual-sided power meter symmetry readout',
                },
                {
                  key: 'showTemperature' as const,
                  label: 'Ambient Temperature (°C / °F)',
                  desc: 'Live head-unit alpine pass temperature',
                },
                {
                  key: 'showGhostComparison' as const,
                  label: 'Ghost Rider PR Comparison',
                  desc: 'Live ghost dot on map + Time Delta badge',
                },
                {
                  key: 'showLapSplits' as const,
                  label: 'Lap & Interval Splits',
                  desc: 'Live lap clock, avg watts & summit km',
                },
                {
                  key: 'showOutroCard' as const,
                  label: '4s Animated Route Flyover Outro',
                  desc: 'Progressive colored route draw-in appended on export',
                },
              ].map((item) => {
                const checked = project.hud[item.key] !== false;
                return (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.07] bg-[#14171D] px-2.5 py-2 hover:border-white/15"
                  >
                    <div className="pr-2">
                      <div className="text-xs font-medium text-slate-200">{item.label}</div>
                      <div className="text-[10px] text-slate-500">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onUpdateHud({ [item.key]: e.target.checked })}
                      className="h-4 w-4 accent-[#2563EB]"
                    />
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded border border-white/[0.08] bg-[#14171D] p-2 space-y-1">
                <span className="block text-[10px] text-slate-400">Rider FTP</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={100}
                    max={550}
                    value={project.hud.ftpWatts}
                    onChange={(e) =>
                      onUpdateHud({
                        ftpWatts: Math.max(100, parseInt(e.target.value || '250', 10)),
                      })
                    }
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-right font-mono-tabular text-xs text-slate-100"
                  />
                  <span className="text-[11px] text-slate-500">W</span>
                </div>
              </div>

              <div className="rounded border border-white/[0.08] bg-[#14171D] p-2 space-y-1">
                <span className="block text-[10px] text-slate-400">Rider Weight</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={40}
                    max={140}
                    value={project.hud.riderWeightKg ?? 70}
                    onChange={(e) =>
                      onUpdateHud({
                        riderWeightKg: Math.max(40, parseInt(e.target.value || '70', 10)),
                      })
                    }
                    className="w-full rounded border border-white/10 bg-[#111317] px-2 py-1 text-right font-mono-tabular text-xs text-slate-100"
                  />
                  <span className="text-[11px] text-slate-500">kg</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* PANEL 4: LOCAL PROJECTS & AUTO-SAVE */}
      {activeTab === 'projects' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <FolderOpen className="h-3.5 w-3.5 text-[#3B82F6]" />
                Local Studio Projects
              </h2>
              <span className="font-mono-tabular text-[10px] text-slate-500">
                Auto-saved {lastAutosaveLabel}
              </span>
            </div>
            <button
              onClick={onOpenNewProjectWizard}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#E5731B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#cc6314] transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              New Ride Project / Quick Mix Wizard
            </button>
            <div className="space-y-1">
              <label className="text-[10px] font-medium text-slate-400">
                Session / Project Name
              </label>
              <input
                value={sessionTitleDraft}
                onChange={(e) => setSessionTitleDraft(e.target.value)}
                onBlur={() => {
                  if (sessionTitleDraft.trim() && sessionTitleDraft.trim() !== project.name) {
                    onRenameSession(sessionTitleDraft.trim());
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && sessionTitleDraft.trim()) {
                    onRenameSession(sessionTitleDraft.trim());
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                placeholder="Enter session title..."
                className="w-full rounded border border-white/10 bg-[#14171D] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onSaveProject}
                className="flex items-center justify-center gap-1.5 rounded-md bg-[#2563EB] px-2.5 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                Save Local
              </button>
              <button
                onClick={onExportProjectJson}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-100 hover:border-white/25 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export File
              </button>
              <button
                onClick={() => projectJsonRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-white/25 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Open File
              </button>
              <button
                onClick={onResetDemo}
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo
              </button>
            </div>
          </section>

          <div className="border-t border-white/[0.08]" />

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-400">
              Saved Snapshots ({savedProjects.length})
            </h3>
            {savedProjects.length === 0 ? (
              <div className="rounded-md border border-white/[0.06] bg-[#14171D] p-3 text-xs text-slate-500">
                No saved project snapshots yet. Click Save Local to keep your current road edit on this computer.
              </div>
            ) : (
              <div className="space-y-1.5">
                {savedProjects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-2.5 py-2"
                  >
                    <button
                      onClick={() => onLoadProject(p)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-medium text-slate-100 hover:text-[#60A5FA]">
                        {p.name}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-slate-500">
                        {p.aspectRatio} · Style #{p.hud.styleId} · {p.clips.length} clips
                      </div>
                    </button>
                    <button
                      onClick={() => onDeleteProject(p.id)}
                      className="ml-2 text-slate-500 hover:text-rose-400"
                      title="Delete project"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
