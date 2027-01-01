import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Award,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Crown,
  Film,
  Flag,
  Layers,
  Loader2,
  Mountain,
  Music,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  applyQuickMixPreset,
  assembleNewRideProject,
  cleanRideTitleFromFilename,
  detectCalloutCandidates,
  detectClimbsAndSprints,
  extractRiderNameFromFitFilename,
  findBestRosterMatchIndex,
  formatRideClock,
  generateIntroFromFit,
  generateMvrFromFit,
  generateOutroFromFit,
  normalizeRiderMatchKey,
  type DetectedCalloutCandidate,
  type DetectedRideSegment,
  type HudKeepOptions,
  type QuickMixPreset,
  type TransitionPackId,
  type WizardClipDraft,
} from '../engine/fitProjectBuilder';
import {
  extractGoproGpmfTelemetry,
  parseTelemetryFile,
  readVideoCreationEpochMs,
  readVideoSyncMetadata,
} from '../engine/telemetryParser';
import type {
  AspectRatio,
  GroupRiderEntry,
  IntroSlateConfig,
  MostValuableRiderConfig,
  OutroCardConfig,
  PipCorner,
  RearCamPipConfig,
  RideTelemetry,
  StudioProject,
  TransitionType,
  UnitSystem,
} from '../types/studio';

export interface WizardBuildPayload {
  project: StudioProject;
  ride: RideTelemetry;
  ghostRide: RideTelemetry | null;
  clipFiles: { id: string; file: File; needsTranscode: boolean }[];
  rearCamFile: { file: File; needsTranscode: boolean } | null;
  musicFile: File | null;
  autoDetectLocationNames: boolean;
}

interface NewProjectWizardModalProps {
  open: boolean;
  onClose: () => void;
  onComplete: (payload: WizardBuildPayload) => void;
}

type WizardStep = 1 | 2 | 3 | 4;

interface PelotonRosterSlot {
  id: string;
  name: string;
  color: string;
  fitFileName?: string | null;
}

const MAX_PELOTON_RIDERS = 12;
const ROSTER_PALETTE = [
  '#E5731B',
  '#38BDF8',
  '#22C55E',
  '#A855F7',
  '#F43F5E',
  '#FACC15',
  '#14B8A6',
  '#FB923C',
  '#60A5FA',
  '#4ADE80',
  '#C084FC',
  '#F87171',
];

const CURATED_HUD_STYLES: {
  id: number;
  name: string;
  tagline: string;
  accent: string;
}[] = [
  {
    id: 56,
    name: 'Velong Pro Peloton',
    tagline: 'Flagship broadcast lower-third',
    accent: '#E5731B',
  },
  {
    id: 76,
    name: 'Velong Radial Dial',
    tagline: 'Animated road cyclist dial',
    accent: '#0C74BC',
  },
  {
    id: 26,
    name: 'Alpine Climber Pro',
    tagline: 'W/kg, grade, VAM & Di2 rail',
    accent: '#10B981',
  },
  {
    id: 65,
    name: 'Wahoo Summit Live',
    tagline: 'Color-coded climb gradients',
    accent: '#F97316',
  },
  {
    id: 71,
    name: 'FT Cycle Care Pro',
    tagline: 'Official sponsor race bar',
    accent: '#288FD4',
  },
];

const MIX_PRESETS: { id: QuickMixPreset; label: string; desc: string }[] = [
  {
    id: 'chronological',
    label: 'Clock-Sync Full',
    desc: 'Full clips in camera timestamp order',
  },
  {
    id: 'action-60',
    label: 'Action Cut · 60s',
    desc: 'Auto-trimmed 60s reel across clips',
  },
  {
    id: 'action-90',
    label: 'Action Cut · 90s',
    desc: 'Balanced 90s ride highlight mix',
  },
  {
    id: 'highlights',
    label: 'FIT Peak Mix',
    desc: 'Short bursts locked to climbs & peaks',
  },
  {
    id: 'timelapse-2x',
    label: '2× Fast Cruise',
    desc: 'Double-speed energetic road cut',
  },
];

const TRANSITION_PACKS: { id: TransitionPackId; label: string }[] = [
  { id: 'bike-dynamic', label: 'Dynamic Bike Pack' },
  { id: 'whip-pans', label: 'Whip Pans' },
  { id: 'speed-zooms', label: 'Speed Zooms' },
  { id: 'clean-crossfade', label: 'Clean Crossfades' },
  { id: 'hard-cuts', label: 'Hard Cuts' },
];

const TRANSITION_OPTIONS: { value: TransitionType; label: string }[] = [
  { value: 'cut', label: 'Hard Cut' },
  { value: 'whip-pan-left', label: 'Whip Pan Left' },
  { value: 'whip-pan-right', label: 'Whip Pan Right' },
  { value: 'speed-zoom-in', label: 'Speed Zoom In' },
  { value: 'speed-zoom-out', label: 'Speed Zoom Out' },
  { value: 'flash-shutter', label: 'Flash Shutter' },
  { value: 'film-burn', label: 'Film Burn' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'luma-fade', label: 'Luma Fade' },
  { value: 'zoom-dissolve', label: 'Zoom Dissolve' },
];

const TRANSCODE_EXT_RE = /\.(mkv|avi|mts|m2ts|insv|360|ts|flv|wmv)$/i;

async function probeVideoFile(file: File): Promise<WizardClipDraft> {
  const id = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const videoUrl = URL.createObjectURL(file);
  const extNeedsTranscode = TRANSCODE_EXT_RE.test(file.name);

  if (extNeedsTranscode) {
    const syncMeta = await readVideoSyncMetadata(file, 15);
    return {
      id,
      file,
      name: file.name,
      videoUrl,
      durationSec: 15,
      creationEpochMs: syncMeta.creationEpochMs,
      creationSource: syncMeta.creationSource,
      gpsLat: syncMeta.gpsLat,
      gpsLon: syncMeta.gpsLon,
      gpsTrack: syncMeta.gpsTrack,
      needsTranscode: true,
      included: true,
      trimStartSec: 0,
      trimEndSec: 15,
      speedMultiplier: 1,
      rideStartSec: 0,
      syncSource: 'spread',
      transitionOut: 'whip-pan-left',
    };
  }

  const probe = await new Promise<{ durationSec: number; needsTranscode: boolean }>((resolve) => {
    const vid = document.createElement('video');
    vid.preload = 'auto';
    vid.muted = true;
    vid.playsInline = true;
    let settled = false;
    let capturedDur = 15;

    const finish = (durationSec: number, needsTranscode: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      vid.onloadedmetadata = null;
      vid.onloadeddata = null;
      vid.onerror = null;
      vid.removeAttribute('src');
      vid.load();
      resolve({ durationSec, needsTranscode });
    };

    const timer = window.setTimeout(() => finish(capturedDur, true), 3000);
    vid.onerror = () => finish(capturedDur, true);
    vid.onloadedmetadata = () => {
      const dur = Number.isFinite(vid.duration) && vid.duration > 0.5 ? vid.duration : 15;
      capturedDur = Number(dur.toFixed(1));
      if (vid.videoWidth === 0) {
        finish(capturedDur, true);
        return;
      }
      if (vid.readyState >= 2) {
        finish(capturedDur, false);
        return;
      }
      // Nudge browser to actually decode frame 1 (catches Windows HEVC .MOV where metadata loads but video frames never decode)
      try {
        vid.currentTime = Math.min(0.05, Math.max(0, dur * 0.01));
      } catch {
        // ignore
      }
    };
    vid.onloadeddata = () => {
      const dur = Number.isFinite(vid.duration) && vid.duration > 0.5 ? Number(vid.duration.toFixed(1)) : capturedDur;
      finish(dur, vid.videoWidth === 0);
    };
    vid.src = videoUrl;
  });

  const syncMeta = await readVideoSyncMetadata(file, probe.durationSec);

  return {
    id,
    file,
    name: file.name,
    videoUrl,
    durationSec: probe.durationSec,
    creationEpochMs: syncMeta.creationEpochMs,
    creationSource: syncMeta.creationSource,
    gpsLat: syncMeta.gpsLat,
    gpsLon: syncMeta.gpsLon,
    gpsTrack: syncMeta.gpsTrack,
    needsTranscode: probe.needsTranscode,
    included: true,
    trimStartSec: 0,
    trimEndSec: probe.durationSec,
    speedMultiplier: 1,
    rideStartSec: 0,
    syncSource: 'spread',
    transitionOut: 'whip-pan-left',
  };
}

export const NewProjectWizardModal: React.FC<NewProjectWizardModalProps> = ({
  open,
  onClose,
  onComplete,
}) => {
  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: Media & FIT state
  const [projectName, setProjectName] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [units, setUnits] = useState<UnitSystem>('metric');
  const [ride, setRide] = useState<RideTelemetry | null>(null);
  const [fitFileName, setFitFileName] = useState<string | null>(null);
  const [parsingFit, setParsingFit] = useState(false);
  const [fitError, setFitError] = useState<string | null>(null);

  const [clips, setClips] = useState<WizardClipDraft[]>([]);
  const [probingClips, setProbingClips] = useState(false);

  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicUrl, setMusicUrl] = useState<string | null>(null);

  // Optional Rear-Camera PiP + Extra FIT/GPX (Ghost PR & Multi-Rider Group Ride)
  const [rearCamFile, setRearCamFile] = useState<File | null>(null);
  const [rearCamNeedsTranscode, setRearCamNeedsTranscode] = useState(false);
  const [rearCamConfig, setRearCamConfig] = useState<RearCamPipConfig | null>(null);
  const [probingRearCam, setProbingRearCam] = useState(false);

  const [ghostRide, setGhostRide] = useState<RideTelemetry | null>(null);
  const [ghostFileName, setGhostFileName] = useState<string | null>(null);
  const [parsingGhost, setParsingGhost] = useState(false);

  const [extraGroupRiders, setExtraGroupRiders] = useState<GroupRiderEntry[]>([]);
  const [parsingGroupRiders, setParsingGroupRiders] = useState(false);
  const [extraFitError, setExtraFitError] = useState<string | null>(null);

  // Peloton Roster (up to 12 riders; index 0 = Lead Rider whose FIT/GPX is e.g. Balo.FITT or Balo.gpx)
  const [pelotonRoster, setPelotonRoster] = useState<PelotonRosterSlot[]>([]);
  const [newRiderName, setNewRiderName] = useState('');
  const [batchMatchingFits, setBatchMatchingFits] = useState(false);
  const [rosterFitStatus, setRosterFitStatus] = useState<string | null>(null);
  const [singleRiderUploadId, setSingleRiderUploadId] = useState<string | null>(null);
  const [rosterDropActive, setRosterDropActive] = useState(false);
  const [dropTargetRiderId, setDropTargetRiderId] = useState<string | null>(null);

  // Step 2: Quick Mix state
  const [mixPreset, setMixPreset] = useState<QuickMixPreset>('chronological');
  const [transitionPack, setTransitionPack] = useState<TransitionPackId>('bike-dynamic');

  // Step 3: Preloaded FIT Keep/Remove state
  const [segments, setSegments] = useState<DetectedRideSegment[]>([]);
  const [callouts, setCallouts] = useState<DetectedCalloutCandidate[]>([]);
  const [hudKeep, setHudKeep] = useState<HudKeepOptions>({
    styleId: 56,
    accentColor: '#E5731B',
    mapLayer: 'velong-club-edition',
    showMap: true,
    showElevation: true,
    showPowerWkg: true,
    showGears: true,
    showPowerBalance: true,
    showTemperature: true,
    showLapSplits: true,
    showLocationBadge: true,
    autoDetectLocationNames: true,
    showSponsorPopups: false,
    showPoweredBy: true,
    riderWeightKg: 70,
    ftpWatts: 280,
  });

  // Step 4: Intro, MVR & Outro (editable, FIT-generated)
  const [introSlate, setIntroSlate] = useState<IntroSlateConfig>({
    enabled: true,
    durationSec: 7,
    rideTitle: 'CLUB ROAD RIDE',
    dateLabel: 'VELONG COMMUNITY · RIDE SESSION',
    routeLabel: '0.0 KM · +0 M',
    weatherLabel: '',
    roster: ['VELONG PELOTON'],
    showFtSponsor: true,
    style: 'velong-hype',
    soundMode: 'freewheel-drop',
  });

  const [mvrCard, setMvrCard] = useState<MostValuableRiderConfig>({
    enabled: true,
    clubLabel: 'VELONG COMMUNITY',
    awardTitle: 'MOST VALUABLE RIDER',
    riderName: 'VELONG RIDER',
    subtitle: 'VELONG COMMUNITY · RIDE STANDOUT',
    photoDataUrl: null,
    stat1Label: 'PEAK POWER',
    stat1Value: '0 W',
    stat2Label: 'TOP SPEED',
    stat2Value: '0 km/h',
    stat3Label: 'AVG EFFORT',
    stat3Value: '0.00 W/kg',
    durationSec: 4,
    theme: 'velong',
    showSponsorPlate: true,
    footerText: 'PRESENTED BY FT CYCLE CARE  ·  VELONG CLUB',
  });

  const [outroCard, setOutroCard] = useState<OutroCardConfig>({
    enabled: true,
    durationSec: 4,
    kickerLabel: 'RIDE SUMMARY',
    title: 'CLUB ROAD RIDE',
    subtitle: 'VELONG COMMUNITY · RIDE RECAP',
    theme: 'velong',
    showRouteMap: true,
    showPoweredByBadge: true,
    footerText: 'VELONG COMMUNITY  ·  POWERED BY FT CYCLE CARE',
    stat1Label: 'DISTANCE',
    stat1Value: '0 km',
    stat2Label: 'ELEVATION GAIN',
    stat2Value: '+0 m',
    stat3Label: 'AVG / MAX SPEED',
    stat3Value: '0 / 0 km/h',
    stat4Label: 'AVG / PEAK POWER',
    stat4Value: '0 / 0 W',
  });

  const fitInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const mvrPhotoInputRef = useRef<HTMLInputElement>(null);
  const rearCamInputRef = useRef<HTMLInputElement>(null);
  const ghostFitInputRef = useRef<HTMLInputElement>(null);
  const groupFitInputRef = useRef<HTMLInputElement>(null);
  const batchRosterFitInputRef = useRef<HTMLInputElement>(null);
  const singleRiderFitInputRef = useRef<HTMLInputElement>(null);

  // Reset error banner when re-opening
  useEffect(() => {
    if (open) {
      setFitError(null);
      setExtraFitError(null);
    }
  }, [open]);

  // Keep introSlate.roster continuously synced with pelotonRoster (up to 12 riders)
  useEffect(() => {
    const names = pelotonRoster.map((r) => r.name.trim()).filter(Boolean).slice(0, MAX_PELOTON_RIDERS);
    setIntroSlate((prev) => ({
      ...prev,
      roster: names.length > 0 ? names : ['VELONG PELOTON'],
    }));
  }, [pelotonRoster]);

  const addRidersToRoster = (rawText: string) => {
    const incoming = rawText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (incoming.length === 0) return;

    setPelotonRoster((prev) => {
      const next = [...prev];
      const existingKeys = new Set(next.map((r) => normalizeRiderMatchKey(r.name)));
      for (const name of incoming) {
        if (next.length >= MAX_PELOTON_RIDERS) break;
        const key = normalizeRiderMatchKey(name);
        if (!key || existingKeys.has(key)) continue;
        existingKeys.add(key);
        next.push({
          id: `rost-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: name.slice(0, 26),
          color: ROSTER_PALETTE[next.length % ROSTER_PALETTE.length],
          fitFileName: null,
        });
      }
      if (prev.length === 0 && next[0]) {
        setMvrCard((m) =>
          !m.riderName || m.riderName === 'VELONG RIDER'
            ? { ...m, riderName: next[0].name.toUpperCase() }
            : m
        );
      }
      return next;
    });
    setNewRiderName('');
  };

  const promoteRiderToLead = (id: string) => {
    setPelotonRoster((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx <= 0) return prev;
      const copy = [...prev];
      const [chosen] = copy.splice(idx, 1);
      copy.unshift(chosen);
      setMvrCard((m) => ({ ...m, riderName: chosen.name.toUpperCase() }));
      return copy;
    });
  };

  const moveRosterRider = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    setPelotonRoster((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const renameRosterRider = (id: string, nextName: string) => {
    setPelotonRoster((prev) => {
      const target = prev.find((r) => r.id === id);
      const oldKey = target ? normalizeRiderMatchKey(target.name) : '';
      if (oldKey) {
        setExtraGroupRiders((gPrev) =>
          gPrev.map((gr) =>
            normalizeRiderMatchKey(gr.name) === oldKey
              ? { ...gr, name: nextName }
              : gr
          )
        );
      }
      return prev.map((r) => (r.id === id ? { ...r, name: nextName } : r));
    });
  };

  const removeRosterRider = (id: string) => {
    setPelotonRoster((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target) {
        const key = normalizeRiderMatchKey(target.name);
        setExtraGroupRiders((gPrev) =>
          gPrev.filter((gr) => normalizeRiderMatchKey(gr.name) !== key)
        );
      }
      return prev.filter((r) => r.id !== id);
    });
  };

  const populateFromRide = (
    parsed: RideTelemetry,
    titleCandidate: string,
    targetUnits: UnitSystem,
    weightKg: number,
    existingPhoto: string | null,
    existingRiderName: string,
    rosterNames?: string[]
  ) => {
    const cleanTitle = titleCandidate.trim() || cleanRideTitleFromFilename(parsed.name);
    setProjectName(cleanTitle);
    setSegments(detectClimbsAndSprints(parsed));
    setCallouts(detectCalloutCandidates(parsed, targetUnits));

    const effectiveRoster =
      rosterNames && rosterNames.length > 0
        ? rosterNames
        : pelotonRoster.map((r) => r.name.trim()).filter(Boolean);

    const nextIntro = generateIntroFromFit(
      parsed,
      cleanTitle,
      targetUnits,
      'VELONG COMMUNITY',
      effectiveRoster.length > 0 ? effectiveRoster : undefined
    );
    setIntroSlate((prev) => ({
      ...nextIntro,
      enabled: prev.enabled,
      durationSec: prev.durationSec || 7,
      style: prev.style ?? 'velong-hype',
      soundMode: prev.soundMode ?? 'freewheel-drop',
      showFtSponsor: prev.showFtSponsor,
    }));

    setMvrCard(
      generateMvrFromFit(
        parsed,
        existingRiderName || effectiveRoster[0] || 'VELONG RIDER',
        weightKg,
        targetUnits,
        existingPhoto
      )
    );
    setOutroCard(generateOutroFromFit(parsed, cleanTitle, targetUnits));
  };

  const handleLoadFitFile = async (file: File, explicitLeadName?: string) => {
    setParsingFit(true);
    setFitError(null);
    try {
      const parsed = await parseTelemetryFile(file);
      setRide(parsed);
      setFitFileName(file.name);

      // Match or insert Lead Rider in the 12-rider Peloton Roster from filename (e.g. "Balo.FITT" or "Balo.gpx" -> "Balo")
      const extractedName = (explicitLeadName || extractRiderNameFromFitFilename(file.name)).trim();
      const nextRoster = [...pelotonRoster];
      const matchIdx = explicitLeadName
        ? nextRoster.findIndex(
            (r) => normalizeRiderMatchKey(r.name) === normalizeRiderMatchKey(explicitLeadName)
          )
        : findBestRosterMatchIndex(
            file.name,
            nextRoster.map((r) => r.name)
          );
      if (matchIdx >= 0) {
        const [matched] = nextRoster.splice(matchIdx, 1);
        nextRoster.unshift({ ...matched, fitFileName: file.name });
      } else if (explicitLeadName && nextRoster.length > 0) {
        nextRoster[0] = { ...nextRoster[0], fitFileName: file.name };
      } else {
        const leadSlot: PelotonRosterSlot = {
          id: `rost-lead-${Date.now().toString(36)}`,
          name: extractedName || 'Lead Rider',
          color: ROSTER_PALETTE[0],
          fitFileName: file.name,
        };
        nextRoster.unshift(leadSlot);
        if (nextRoster.length > MAX_PELOTON_RIDERS) nextRoster.length = MAX_PELOTON_RIDERS;
      }
      setPelotonRoster(nextRoster);
      const updatedNames = nextRoster.map((r) => r.name);

      const resolvedLeadName =
        updatedNames[0] || extractedName || 'VELONG RIDER';
      const title =
        projectName.trim() || `${resolvedLeadName} · Velong Ride`;

      populateFromRide(
        parsed,
        title,
        units,
        hudKeep.riderWeightKg,
        mvrCard.photoDataUrl,
        mvrCard.riderName && mvrCard.riderName !== 'VELONG RIDER'
          ? mvrCard.riderName
          : resolvedLeadName,
        updatedNames
      );
      setClips((prev) =>
        prev.length > 0 ? applyQuickMixPreset(prev, parsed, mixPreset, transitionPack) : prev
      );
      setRosterFitStatus(`Lead rider "${resolvedLeadName}" linked to ${file.name}`);
    } catch (err) {
      setFitError(
        err instanceof Error
          ? err.message
          : 'Could not read that telemetry file. Use Garmin/Wahoo .FIT, .FITT, .GPX, or .TCX.'
      );
    } finally {
      setParsingFit(false);
    }
  };

  const handleAddVideoFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith('video/') ||
        /\.(mp4|mov|mkv|webm|avi|mts|m2ts|insv|360|ts|m4v)$/i.test(f.name)
    );
    if (files.length === 0) return;

    setProbingClips(true);
    try {
      const probed = await Promise.all(files.map((f) => probeVideoFile(f)));

      // If no .FIT file loaded yet and first MP4 has embedded GoPro GPMF GPS, auto-extract as helpful fallback
      let effectiveRide = ride;
      if (!effectiveRide) {
        for (const item of probed) {
          if (item.name.toLowerCase().endsWith('.mp4')) {
            const gpmf = await extractGoproGpmfTelemetry(item.file, item.durationSec);
            if (gpmf) {
              effectiveRide = gpmf;
              setRide(gpmf);
              setFitFileName(`${item.name} (GoPro GPS)`);
              populateFromRide(
                gpmf,
                projectName.trim() || cleanRideTitleFromFilename(item.name),
                units,
                hudKeep.riderWeightKg,
                mvrCard.photoDataUrl,
                mvrCard.riderName
              );
              break;
            }
          }
        }
      }

      if (!projectName.trim() && probed[0]) {
        const cleaned = cleanRideTitleFromFilename(probed[0].name);
        setProjectName(cleaned);
      }

      setClips((prev) => {
        const merged = [...prev, ...probed];
        return applyQuickMixPreset(merged, effectiveRide, mixPreset, transitionPack);
      });
    } finally {
      setProbingClips(false);
    }
  };

  const handleLoadRearCamFile = async (file: File) => {
    setProbingRearCam(true);
    try {
      const probed = await probeVideoFile(file);
      let syncOffsetMs = 0;
      const primaryEpoch = clips[0]?.creationEpochMs;
      if (primaryEpoch && probed.creationEpochMs) {
        const deltaMs = primaryEpoch - probed.creationEpochMs;
        if (Math.abs(deltaMs) < 1000 * 60 * 60 * 3) {
          syncOffsetMs = Math.round(deltaMs);
        }
      }
      setRearCamFile(file);
      setRearCamNeedsTranscode(probed.needsTranscode);
      setRearCamConfig({
        enabled: true,
        sourceType: 'file',
        name: file.name,
        videoUrl: probed.videoUrl,
        syncOffsetMs,
        corner: 'bottom-right',
        sizePct: 26,
        mirrorHorizontal: true,
      });
    } finally {
      setProbingRearCam(false);
    }
  };

  const handleLoadGhostFit = async (file: File) => {
    setParsingGhost(true);
    setExtraFitError(null);
    try {
      const parsed = await parseTelemetryFile(file);
      setGhostRide(parsed);
      setGhostFileName(file.name);
    } catch (err) {
      setExtraFitError(
        err instanceof Error ? err.message : 'Could not read Ghost PR .FIT/.GPX file.'
      );
    } finally {
      setParsingGhost(false);
    }
  };

  const buildGroupRiderEntry = (
    riderName: string,
    parsed: RideTelemetry,
    colorHex: string,
    baseRide: RideTelemetry | null,
    idx: number
  ): GroupRiderEntry => {
    const cleanName = riderName.trim().slice(0, 26) || `Teammate ${idx + 1}`;
    const tag =
      cleanName
        .split(/\s+/)
        .map((w) => w[0]?.toUpperCase())
        .join('')
        .slice(0, 3) || 'FIT';
    const baseW = Math.max(120, baseRide?.summary.avgPowerW || 235);
    const mateW = Math.max(100, parsed.summary.avgPowerW || 220);
    return {
      id: `gr-wiz-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      tag,
      color: colorHex,
      weightKg: 70,
      powerOffsetPct: Number((((mateW - baseW) / baseW) * 100).toFixed(1)),
      speedOffsetKph: Number(
        ((parsed.summary.avgSpeedKph || 32) - (baseRide?.summary.avgSpeedKph || 32)).toFixed(1)
      ),
      telemetry: parsed,
    };
  };

  const handleAddGroupFitFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setParsingGroupRiders(true);
    setExtraFitError(null);
    try {
      const parsedEntries: GroupRiderEntry[] = [];
      const rosterAdditions: { name: string; fileName: string; color: string }[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const parsed = await parseTelemetryFile(file);
        const fileRiderName = extractRiderNameFromFitFilename(file.name);
        const matchedIdx = findBestRosterMatchIndex(
          file.name,
          pelotonRoster.map((slot) => slot.name)
        );
        const matchedSlot = matchedIdx >= 0 ? pelotonRoster[matchedIdx] : undefined;
        const idx = extraGroupRiders.length + parsedEntries.length;
        const color =
          matchedSlot?.color ?? ROSTER_PALETTE[(idx + 1) % ROSTER_PALETTE.length];
        const finalName = matchedSlot?.name || fileRiderName;
        parsedEntries.push(buildGroupRiderEntry(finalName, parsed, color, ride, idx));
        rosterAdditions.push({ name: finalName, fileName: file.name, color });
      }
      setExtraGroupRiders((prev) => {
        const next = [...prev];
        for (const entry of parsedEntries) {
          const eKey = normalizeRiderMatchKey(entry.name);
          const existingIdx = next.findIndex((x) => normalizeRiderMatchKey(x.name) === eKey);
          if (existingIdx >= 0) next[existingIdx] = entry;
          else next.push(entry);
        }
        return next;
      });
      setPelotonRoster((prev) => {
        const next = [...prev];
        for (const item of rosterAdditions) {
          const key = normalizeRiderMatchKey(item.name);
          const existingIdx = next.findIndex((r) => normalizeRiderMatchKey(r.name) === key);
          if (existingIdx >= 0) {
            next[existingIdx] = { ...next[existingIdx], fitFileName: item.fileName };
          } else if (next.length < MAX_PELOTON_RIDERS) {
            next.push({
              id: `rost-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              name: item.name,
              color: item.color,
              fitFileName: item.fileName,
            });
          }
        }
        return next;
      });
    } catch (err) {
      setExtraFitError(
        err instanceof Error
          ? err.message
          : 'Could not parse one of the teammate .FIT / .FITT / .GPX files.'
      );
    } finally {
      setParsingGroupRiders(false);
    }
  };

  /**
   * Smart Batch Upload: matches uploaded .FIT / .FITT / .GPX / .TCX files (e.g. Balo.FITT, Balo.gpx, Tunde_Ride.gpx)
   * directly to Peloton Roster names! If Rider #1 (Lead Rider) matches a file, it automatically
   * loads as the Primary Lead Ride Telemetry; all other files link as synced teammates.
   */
  const handleBatchMatchRosterFits = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => /\.(fitt|fit|gpx|tcx)$/i.test(f.name));
    if (files.length === 0) {
      setExtraFitError('Drop or select .FIT, .FITT, .GPX, or .TCX telemetry files.');
      return;
    }
    setBatchMatchingFits(true);
    setExtraFitError(null);
    setFitError(null);
    setRosterFitStatus(null);
    try {
      const rosterNamesSnapshot = pelotonRoster.map((r) => r.name);
      let leadFile: File | null = null;
      const teammateFiles: File[] = [];

      for (const f of files) {
        const matchedIdx = findBestRosterMatchIndex(f.name, rosterNamesSnapshot);
        if (!leadFile && matchedIdx === 0) {
          leadFile = f;
        } else {
          teammateFiles.push(f);
        }
      }

      // If no Lead ride is loaded yet and no filename matched Rider #1, use the first file as Lead
      if (!leadFile && !ride && teammateFiles.length > 0) {
        leadFile = teammateFiles.shift() || null;
      }

      let matchedLeadName: string | null = null;
      let activeLeadRide = ride;

      const workingRoster = [...pelotonRoster];

      if (leadFile) {
        const parsedLead = await parseTelemetryFile(leadFile);
        activeLeadRide = parsedLead;
        setRide(parsedLead);
        setFitFileName(leadFile.name);
        const leadMatchIdx = findBestRosterMatchIndex(
          leadFile.name,
          workingRoster.map((r) => r.name)
        );
        const leadName =
          (leadMatchIdx >= 0 ? workingRoster[leadMatchIdx].name : null) ||
          extractRiderNameFromFitFilename(leadFile.name);
        matchedLeadName = leadName;

        if (leadMatchIdx >= 0) {
          const [item] = workingRoster.splice(leadMatchIdx, 1);
          workingRoster.unshift({ ...item, fitFileName: leadFile.name });
        } else {
          workingRoster.unshift({
            id: `rost-lead-${Date.now().toString(36)}`,
            name: leadName,
            color: ROSTER_PALETTE[0],
            fitFileName: leadFile.name,
          });
          if (workingRoster.length > MAX_PELOTON_RIDERS) workingRoster.length = MAX_PELOTON_RIDERS;
        }
        setPelotonRoster([...workingRoster]);

        const nextNames = workingRoster.map((r) => r.name);
        const title = projectName.trim() || `${leadName} · Velong Ride`;
        populateFromRide(
          parsedLead,
          title,
          units,
          hudKeep.riderWeightKg,
          mvrCard.photoDataUrl,
          mvrCard.riderName && mvrCard.riderName !== 'VELONG RIDER'
            ? mvrCard.riderName
            : leadName,
          nextNames
        );
        setClips((prev) =>
          prev.length > 0 ? applyQuickMixPreset(prev, parsedLead, mixPreset, transitionPack) : prev
        );
      }

      let teammateLinkedCount = 0;
      if (teammateFiles.length > 0) {
        const parsedTeammates: GroupRiderEntry[] = [];
        const fileLinks: { name: string; fileName: string; color: string }[] = [];

        for (let i = 0; i < teammateFiles.length; i++) {
          const f = teammateFiles[i];
          const parsed = await parseTelemetryFile(f);
          const extracted = extractRiderNameFromFitFilename(f.name);
          const matchedIdx = findBestRosterMatchIndex(
            f.name,
            workingRoster.map((slot) => slot.name)
          );
          const existingSlot = matchedIdx >= 0 ? workingRoster[matchedIdx] : undefined;
          const finalName = existingSlot?.name || extracted;
          const color =
            existingSlot?.color ??
            ROSTER_PALETTE[(extraGroupRiders.length + i + 1) % ROSTER_PALETTE.length];
          parsedTeammates.push(
            buildGroupRiderEntry(finalName, parsed, color, activeLeadRide, extraGroupRiders.length + i)
          );
          fileLinks.push({ name: finalName, fileName: f.name, color });
          teammateLinkedCount++;
        }

        setExtraGroupRiders((prev) => {
          const next = [...prev];
          for (const entry of parsedTeammates) {
            const eKey = normalizeRiderMatchKey(entry.name);
            const idx = next.findIndex((x) => normalizeRiderMatchKey(x.name) === eKey);
            if (idx >= 0) next[idx] = entry;
            else next.push(entry);
          }
          return next;
        });

        setPelotonRoster((prev) => {
          const next = [...prev];
          for (const link of fileLinks) {
            const key = normalizeRiderMatchKey(link.name);
            const idx = next.findIndex((r) => normalizeRiderMatchKey(r.name) === key);
            if (idx >= 0) {
              next[idx] = { ...next[idx], fitFileName: link.fileName };
            } else if (next.length < MAX_PELOTON_RIDERS) {
              next.push({
                id: `rost-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                name: link.name,
                color: link.color,
                fitFileName: link.fileName,
              });
            }
          }
          return next;
        });
      }

      const parts: string[] = [];
      if (matchedLeadName && leadFile) parts.push(`Lead "${matchedLeadName}" ← ${leadFile.name}`);
      if (teammateLinkedCount > 0) {
        parts.push(
          `${teammateLinkedCount} teammate file${teammateLinkedCount === 1 ? '' : 's'} linked`
        );
      }
      if (parts.length > 0) {
        setRosterFitStatus(parts.join(' · '));
      }
    } catch (err) {
      setExtraFitError(
        err instanceof Error
          ? err.message
          : 'Could not parse one of the uploaded .FIT / .FITT / .GPX files.'
      );
    } finally {
      setBatchMatchingFits(false);
    }
  };

  const handleUploadFitForSingleRider = async (riderId: string, file: File) => {
    const idx = pelotonRoster.findIndex((r) => r.id === riderId);
    if (idx < 0) return;
    const slot = pelotonRoster[idx];
    if (idx === 0) {
      await handleLoadFitFile(file, slot.name);
      return;
    }
    setParsingGroupRiders(true);
    setExtraFitError(null);
    try {
      const parsed = await parseTelemetryFile(file);
      const entry = buildGroupRiderEntry(slot.name, parsed, slot.color, ride, idx);
      setExtraGroupRiders((prev) => {
        const key = normalizeRiderMatchKey(slot.name);
        const existingIdx = prev.findIndex((x) => normalizeRiderMatchKey(x.name) === key);
        if (existingIdx >= 0) {
          const copy = [...prev];
          copy[existingIdx] = entry;
          return copy;
        }
        return [...prev, entry];
      });
      setPelotonRoster((prev) =>
        prev.map((r) => (r.id === riderId ? { ...r, fitFileName: file.name } : r))
      );
      setRosterFitStatus(`Linked ${file.name} to ${slot.name}`);
    } catch (err) {
      setExtraFitError(
        err instanceof Error ? err.message : `Could not parse ${file.name}.`
      );
    } finally {
      setParsingGroupRiders(false);
    }
  };

  const handleApplyMixPreset = (nextPreset: QuickMixPreset) => {
    setMixPreset(nextPreset);
    setClips((prev) => applyQuickMixPreset(prev, ride, nextPreset, transitionPack));
  };

  const handleApplyTransitionPack = (nextPack: TransitionPackId) => {
    setTransitionPack(nextPack);
    setClips((prev) => applyQuickMixPreset(prev, ride, mixPreset, nextPack));
  };

  const handleUnitsChange = (nextUnits: UnitSystem) => {
    setUnits(nextUnits);
    if (ride) {
      setCallouts(detectCalloutCandidates(ride, nextUnits));
      setIntroSlate((prev) => ({
        ...generateIntroFromFit(ride, projectName || ride.name, nextUnits),
        enabled: prev.enabled,
        durationSec: prev.durationSec,
        roster: prev.roster,
        showFtSponsor: prev.showFtSponsor,
      }));
      setMvrCard((prev) => ({
        ...generateMvrFromFit(
          ride,
          prev.riderName,
          hudKeep.riderWeightKg,
          nextUnits,
          prev.photoDataUrl
        ),
        enabled: prev.enabled,
        durationSec: prev.durationSec,
        theme: prev.theme,
      }));
      setOutroCard((prev) => ({
        ...generateOutroFromFit(ride, projectName || ride.name, nextUnits),
        enabled: prev.enabled,
        durationSec: prev.durationSec,
        theme: prev.theme,
        showRouteMap: prev.showRouteMap,
        showPoweredByBadge: prev.showPoweredByBadge,
      }));
    }
  };

  const handleRegenerateCardsFromFit = () => {
    if (!ride) return;
    const title = projectName.trim() || cleanRideTitleFromFilename(ride.name);
    const rosterNames = pelotonRoster.map((r) => r.name.trim()).filter(Boolean);
    const nextIntro = generateIntroFromFit(
      ride,
      title,
      units,
      'VELONG COMMUNITY',
      rosterNames.length > 0 ? rosterNames : undefined
    );
    setIntroSlate((prev) => ({
      ...nextIntro,
      enabled: prev.enabled,
      durationSec: prev.durationSec || 7,
      style: prev.style ?? 'velong-hype',
      soundMode: prev.soundMode ?? 'freewheel-drop',
    }));
    setMvrCard((prev) => ({
      ...generateMvrFromFit(
        ride,
        prev.riderName,
        hudKeep.riderWeightKg,
        units,
        prev.photoDataUrl
      ),
      enabled: prev.enabled,
      durationSec: prev.durationSec,
      theme: prev.theme,
    }));
    setOutroCard((prev) => ({
      ...generateOutroFromFit(ride, title, units),
      enabled: prev.enabled,
      durationSec: prev.durationSec,
      theme: prev.theme,
      showRouteMap: prev.showRouteMap,
      showPoweredByBadge: prev.showPoweredByBadge,
    }));
  };

  const moveClip = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= clips.length) return;
    setClips((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const updateClip = (id: string, patch: Partial<WizardClipDraft>) => {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeClip = (id: string) => {
    setClips((prev) => prev.filter((c) => c.id !== id));
  };

  const includedClips = useMemo(() => clips.filter((c) => c.included), [clips]);

  const estimatedMixDurationSec = useMemo(() => {
    const body = includedClips.reduce((acc, c) => {
      const span = Math.max(0.5, c.trimEndSec - c.trimStartSec);
      return acc + span / Math.max(0.25, c.speedMultiplier);
    }, 0);
    const intro = introSlate.enabled ? introSlate.durationSec : 0;
    const mvr = mvrCard.enabled ? mvrCard.durationSec : 0;
    const outro = outroCard.enabled ? outroCard.durationSec : 0;
    return Number((body + intro + mvr + outro).toFixed(1));
  }, [includedClips, introSlate, mvrCard, outroCard]);

  const keptSegmentCount = useMemo(
    () => segments.filter((s) => s.enabled).length,
    [segments]
  );
  const keptCalloutCount = useMemo(
    () => callouts.filter((c) => c.enabled).length,
    [callouts]
  );

  const canBuild = Boolean(ride && includedClips.length > 0 && !parsingFit && !probingClips);

  const handleBuildProject = () => {
    if (!ride || includedClips.length === 0) return;

    const finalRosterNames = pelotonRoster
      .map((r) => r.name.trim())
      .filter(Boolean)
      .slice(0, MAX_PELOTON_RIDERS);

    const finalIntro: IntroSlateConfig = {
      ...introSlate,
      durationSec: Math.max(3, introSlate.durationSec || 7),
      style: introSlate.style ?? 'velong-hype',
      soundMode: introSlate.soundMode ?? 'freewheel-drop',
      roster: finalRosterNames.length > 0 ? finalRosterNames : introSlate.roster,
    };

    const assembled = assembleNewRideProject({
      projectName: projectName.trim() || cleanRideTitleFromFilename(ride.name),
      aspectRatio,
      units,
      ride,
      clips,
      segments,
      callouts,
      introSlate: finalIntro,
      mvrCard,
      outroCard,
      hudKeep,
      musicFile: musicFile && musicUrl ? { name: musicFile.name, url: musicUrl } : null,
      rearCam: rearCamConfig,
      hasGhostRide: Boolean(ghostRide),
      extraGroupRiders,
    });

    onComplete({
      project: assembled,
      ride,
      ghostRide,
      clipFiles: includedClips.map((c) => ({
        id: c.id,
        file: c.file,
        needsTranscode: c.needsTranscode,
      })),
      rearCamFile: rearCamFile
        ? { file: rearCamFile, needsTranscode: rearCamNeedsTranscode }
        : null,
      musicFile,
      autoDetectLocationNames: hudKeep.showLocationBadge && hudKeep.autoDetectLocationNames,
    });
    onClose();
  };

  if (!open) return null;

  const isImp = units === 'imperial';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#14171D] text-slate-100 shadow-2xl">
        {/* HIDDEN FILE INPUTS */}
        <input
          ref={fitInputRef}
          type="file"
          accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleLoadFitFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*,.mp4,.mov,.mkv,.webm,.avi,.mts,.m2ts,.insv,.360"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleAddVideoFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={musicInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setMusicFile(f);
              setMusicUrl(URL.createObjectURL(f));
            }
            e.target.value = '';
          }}
        />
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
                  setMvrCard((prev) => ({ ...prev, photoDataUrl: reader.result as string }));
                }
              };
              reader.readAsDataURL(f);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={rearCamInputRef}
          type="file"
          accept="video/*,.mp4,.mov,.mkv,.webm,.avi,.mts,.m2ts,.insv,.360"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleLoadRearCamFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={ghostFitInputRef}
          type="file"
          accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleLoadGhostFit(f);
            e.target.value = '';
          }}
        />
        <input
          ref={groupFitInputRef}
          type="file"
          accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleAddGroupFitFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={batchRosterFitInputRef}
          type="file"
          accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleBatchMatchRosterFits(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={singleRiderFitInputRef}
          type="file"
          accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && singleRiderUploadId) {
              void handleUploadFitForSingleRider(singleRiderUploadId, f);
            }
            setSingleRiderUploadId(null);
            e.target.value = '';
          }}
        />

        {/* MODAL HEADER */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#181B20] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-white">
              <Sparkles className="h-4 w-4 text-[#E5731B]" />
              New Ride Project &amp; Quick Video Mix
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Start clean with your own video clip(s) and .FIT/.GPX telemetry — climbs, sprints, Intro, MVR, and Outro preload automatically.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close wizard"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4-STEP NAVIGATION BAR */}
        <div className="grid grid-cols-4 border-b border-white/[0.08] bg-[#111317] text-xs">
          {(
            [
              { id: 1 as WizardStep, label: '1. Media & FIT', ready: Boolean(ride && clips.length > 0) },
              { id: 2 as WizardStep, label: '2. Quick Mix', ready: includedClips.length > 0 },
              { id: 3 as WizardStep, label: '3. FIT Data Keep/Remove', ready: Boolean(ride) },
              { id: 4 as WizardStep, label: '4. Intro · MVR · Outro', ready: Boolean(ride) },
            ] as const
          ).map((t) => {
            const active = step === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setStep(t.id)}
                className={`relative flex items-center justify-center gap-1.5 px-3 py-2.5 font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#181B20] text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#2563EB]'
                    : 'text-slate-400 hover:bg-white/[0.03] hover:text-slate-200'
                }`}
              >
                {t.ready && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ===================== STEP 1: MEDIA & FIT ===================== */}
          {step === 1 && (
            <div className="space-y-5">
              {/* Two Drop / Picker Zones */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* FIT / GPX CARD */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files?.[0];
                    if (f) void handleLoadFitFile(f);
                  }}
                  className={`flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                    ride
                      ? 'border-emerald-500/40 bg-[#181B20]'
                      : 'border-dashed border-white/15 bg-[#111317] hover:border-[#E5731B]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Activity className="h-4 w-4 text-[#E5731B]" />
                        Lead Rider Telemetry (.FIT / .FITT / .GPX)
                      </span>
                      {ride && (
                        <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                          {ride.sourceFormat} · {ride.samples.length.toLocaleString()} pts
                        </span>
                      )}
                    </div>

                    {parsingFit ? (
                      <div className="mt-4 flex items-center gap-2 text-xs text-slate-300">
                        <Loader2 className="h-4 w-4 animate-spin text-[#E5731B]" />
                        Analyzing climbs, sprints, laps, and ride stats...
                      </div>
                    ) : ride ? (
                      <div className="mt-3 space-y-2">
                        <div className="truncate text-xs font-medium text-slate-200">
                          {fitFileName || ride.name}
                          {pelotonRoster[0]?.name && (
                            <span className="ml-1.5 rounded bg-[#E5731B]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FDBA74]">
                              LEAD: {pelotonRoster[0].name.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] leading-relaxed tabular-nums text-slate-300">
                          {isImp
                            ? `${(ride.summary.totalDistanceKm * 0.621371).toFixed(1)} mi · +${Math.round(
                                ride.summary.totalElevationGainM * 3.28084
                              ).toLocaleString()} ft`
                            : `${ride.summary.totalDistanceKm.toFixed(1)} km · +${Math.round(
                                ride.summary.totalElevationGainM
                              ).toLocaleString()} m`}{' '}
                          · {formatRideClock(ride.summary.durationSec)}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-400">
                          Avg{' '}
                          {isImp
                            ? `${(ride.summary.avgSpeedKph * 0.621371).toFixed(1)} mph`
                            : `${ride.summary.avgSpeedKph.toFixed(1)} km/h`}{' '}
                          · Max{' '}
                          {isImp
                            ? `${(ride.summary.maxSpeedKph * 0.621371).toFixed(1)} mph`
                            : `${ride.summary.maxSpeedKph.toFixed(1)} km/h`}{' '}
                          · {Math.round(ride.summary.avgPowerW)}W avg · {Math.round(ride.summary.maxPowerW)}W peak
                        </div>
                        <div className="text-[11px] text-emerald-300/90">
                          Preloaded {segments.length} climbs/sprints, {callouts.length} peak callouts, 7s Hit Intro, MVR &amp; Outro.
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                        Drop your lead rider&apos;s <span className="font-mono text-slate-200">Name.FITT</span> / <span className="font-mono text-slate-200">.FIT</span> (e.g. <span className="font-mono text-[#FDBA74]">Balo.FITT</span>) — it auto-links to the Peloton Roster below.
                      </p>
                    )}

                    {fitError && (
                      <p className="mt-2 text-xs text-rose-400">{fitError}</p>
                    )}
                  </div>

                  <div className="mt-4">
                    <button
                      onClick={() => fitInputRef.current?.click()}
                      className={`flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                        ride
                          ? 'border border-white/10 bg-[#20242B] text-slate-200 hover:border-white/25'
                          : 'bg-[#E5731B] text-white hover:bg-[#cc6314]'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {ride ? 'Replace Lead .FIT / .FITT File' : 'Select Lead .FIT / .FITT / .GPX'}
                    </button>
                  </div>
                </div>

                {/* VIDEO CLIPS CARD */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) {
                      void handleAddVideoFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                    clips.length > 0
                      ? 'border-[#3B82F6]/45 bg-[#181B20]'
                      : 'border-dashed border-white/15 bg-[#111317] hover:border-[#3B82F6]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Film className="h-4 w-4 text-[#3B82F6]" />
                        Video Clip(s) — Single or Multi-Clip Mix
                      </span>
                      {clips.length > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-[#93C5FD]">
                          {clips.length} clip{clips.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    {probingClips ? (
                      <div className="mt-4 flex items-center gap-2 text-xs text-slate-300">
                        <Loader2 className="h-4 w-4 animate-spin text-[#3B82F6]" />
                        Reading video duration &amp; camera UTC clock...
                      </div>
                    ) : clips.length > 0 ? (
                      <div className="mt-3 max-h-28 space-y-1.5 overflow-y-auto pr-1">
                        {clips.map((c, idx) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between gap-2 rounded bg-[#111317] px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="min-w-0 truncate text-slate-200">
                              <span className="mr-1.5 font-mono text-slate-500">{idx + 1}.</span>
                              {c.name}
                            </span>
                            <span className="shrink-0 font-mono tabular-nums text-slate-400">
                              {c.durationSec.toFixed(1)}s
                              {c.needsTranscode ? ' · Auto H.264' : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                        Add one full ride video or select multiple action-cam clips recorded during the same ride. GoPro HEVC, MOV, MP4, and MKV auto-fix automatically.
                      </p>
                    )}
                  </div>

                  <div className="mt-4">
                    <button
                      onClick={() => videoInputRef.current?.click()}
                      className={`flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                        clips.length > 0
                          ? 'border border-white/10 bg-[#20242B] text-slate-200 hover:border-white/25'
                          : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {clips.length > 0 ? 'Add More Video Clips' : 'Select 1 or Multiple Videos'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Project Basics Row */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-white/[0.08] bg-[#181B20] p-4 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                    Project / Ride Title
                  </label>
                  <input
                    value={projectName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setProjectName(v);
                      setIntroSlate((prev) => ({
                        ...prev,
                        rideTitle: v.trim() ? v.toUpperCase() : prev.rideTitle,
                      }));
                      setOutroCard((prev) => ({
                        ...prev,
                        title: v.trim() ? v.toUpperCase() : prev.title,
                      }));
                    }}
                    placeholder="e.g. Saturday Velong Coastal Loop"
                    className="w-full rounded-md border border-white/10 bg-[#111317] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                    Video Format
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['16:9', '9:16', '4:5'] as AspectRatio[]).map((ar) => (
                      <button
                        key={ar}
                        onClick={() => setAspectRatio(ar)}
                        className={`rounded-md border py-1.5 font-mono text-[11px] font-medium transition-colors ${
                          aspectRatio === ar
                            ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                            : 'border-white/10 bg-[#111317] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {ar}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                    Units
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {(['metric', 'imperial'] as UnitSystem[]).map((u) => (
                      <button
                        key={u}
                        onClick={() => handleUnitsChange(u)}
                        className={`rounded-md border py-1.5 text-[11px] font-medium transition-colors ${
                          units === u
                            ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                            : 'border-white/10 bg-[#111317] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {u === 'metric' ? 'km/h' : 'mph'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                    Music (Optional)
                  </label>
                  {musicFile ? (
                    <div className="flex items-center justify-between gap-1 rounded-md border border-sky-500/40 bg-[#111317] px-2 py-1.5 text-[11px] text-sky-300">
                      <span className="truncate">{musicFile.name}</span>
                      <button
                        onClick={() => {
                          setMusicFile(null);
                          setMusicUrl(null);
                        }}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => musicInputRef.current?.click()}
                      className="flex w-full items-center justify-center gap-1 rounded-md border border-white/10 bg-[#111317] py-1.5 text-[11px] font-medium text-slate-300 hover:border-white/25 hover:text-white"
                    >
                      <Music className="h-3 w-3 text-sky-400" />
                      Add Track
                    </button>
                  )}
                </div>
              </div>

              {/* PELOTON ROSTER MENU (UP TO 12 RIDERS + AUTO-MATCH TO Name.FITT / .FIT / .GPX FILES) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setRosterDropActive(true);
                }}
                onDragLeave={() => setRosterDropActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setRosterDropActive(false);
                  if (e.dataTransfer.files?.length) {
                    void handleBatchMatchRosterFits(e.dataTransfer.files);
                  }
                }}
                className={`space-y-3 rounded-lg border p-4 transition-colors ${
                  rosterDropActive
                    ? 'border-[#E5731B] bg-[#E5731B]/10 ring-1 ring-[#E5731B]/60'
                    : 'border-[#E5731B]/35 bg-[#181B20]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Users className="h-4 w-4 text-[#E5731B]" />
                      Peloton Roster (Up to 12 Riders) &amp; .FIT / .FITT / .GPX Auto-Matcher
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-200">
                        {pelotonRoster.length} / {MAX_PELOTON_RIDERS}
                      </span>
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Add everyone riding today so they appear in the 7s Velong Hit Intro roster. Rider #1 is the <strong className="text-[#FDBA74]">Lead Rider</strong> — upload or drop <span className="font-mono text-slate-200">.FITT</span> / <span className="font-mono text-slate-200">.FIT</span> / <span className="font-mono text-slate-200">.GPX</span> files (e.g. <span className="font-mono text-[#FDBA74]">Balo.FITT</span> or <span className="font-mono text-[#FDBA74]">Balo.gpx</span>) to auto-match by rider name.
                    </p>
                  </div>
                  <button
                    onClick={() => batchRosterFitInputRef.current?.click()}
                    disabled={batchMatchingFits}
                    className="flex items-center gap-1.5 rounded-md border border-[#E5731B]/60 bg-[#E5731B]/15 px-3 py-1.5 text-[11px] font-semibold text-[#FDBA74] hover:bg-[#E5731B] hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {batchMatchingFits ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Batch Match .FIT / .FITT / .GPX
                  </button>
                </div>

                {/* Add Rider Input Bar */}
                <div className="flex gap-2">
                  <input
                    value={newRiderName}
                    onChange={(e) => setNewRiderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addRidersToRoster(newRiderName);
                      }
                    }}
                    disabled={pelotonRoster.length >= MAX_PELOTON_RIDERS}
                    placeholder={
                      pelotonRoster.length >= MAX_PELOTON_RIDERS
                        ? 'Maximum 12 riders reached'
                        : 'Type rider name(s) — e.g. Balo, Tunde, Chidi, Sola (press Enter)'
                    }
                    className="flex-1 rounded-md border border-white/10 bg-[#111317] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#E5731B] focus:outline-none disabled:opacity-50"
                  />
                  <button
                    onClick={() => addRidersToRoster(newRiderName)}
                    disabled={!newRiderName.trim() || pelotonRoster.length >= MAX_PELOTON_RIDERS}
                    className="flex items-center gap-1 rounded-md bg-[#E5731B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#cc6314] disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Rider
                  </button>
                </div>

                {rosterFitStatus && (
                  <div className="flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{rosterFitStatus}</span>
                  </div>
                )}

                {/* Numbered 1-to-12 Peloton Roster Grid */}
                {pelotonRoster.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {pelotonRoster.map((slot, idx) => {
                      const isLead = idx === 0;
                      const cleanStem = slot.name.trim().replace(/\s+/g, '_') || `Rider${idx + 1}`;
                      const expectedHint = `${cleanStem}.FITT / .GPX`;
                      const matchedGroup = !isLead
                        ? extraGroupRiders.find(
                            (g) => normalizeRiderMatchKey(g.name) === normalizeRiderMatchKey(slot.name)
                          )
                        : null;
                      const linkedFile =
                        slot.fitFileName || (isLead && ride ? fitFileName : null);
                      const isDropHover = dropTargetRiderId === slot.id;

                      return (
                        <div
                          key={slot.id}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDropTargetRiderId(slot.id);
                          }}
                          onDragLeave={(e) => {
                            e.stopPropagation();
                            if (dropTargetRiderId === slot.id) setDropTargetRiderId(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDropTargetRiderId(null);
                            setRosterDropActive(false);
                            const droppedFile = e.dataTransfer.files?.[0];
                            if (droppedFile) {
                              void handleUploadFitForSingleRider(slot.id, droppedFile);
                            }
                          }}
                          className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 transition-colors ${
                            isDropHover
                              ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/60'
                              : isLead
                                ? 'border-[#E5731B]/60 bg-[#E5731B]/10'
                                : 'border-white/[0.08] bg-[#111317]'
                          }`}
                        >
                          <span className="w-5 shrink-0 font-mono text-[10px] font-bold tabular-nums text-slate-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: slot.color }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <input
                                value={slot.name}
                                onChange={(e) => renameRosterRider(slot.id, e.target.value)}
                                className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white focus:outline-none"
                              />
                              {isLead && (
                                <span className="shrink-0 rounded bg-[#E5731B] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#0A0D14]">
                                  LEAD
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px]">
                              {linkedFile ? (
                                <span className="truncate text-emerald-400">
                                  ✓ {linkedFile}
                                  {matchedGroup?.telemetry?.summary.avgPowerW
                                    ? ` · ${Math.round(matchedGroup.telemetry.summary.avgPowerW)}W`
                                    : isLead && ride?.summary.avgPowerW
                                      ? ` · ${Math.round(ride.summary.avgPowerW)}W`
                                      : ''}
                                </span>
                              ) : (
                                <span className="truncate text-slate-500">
                                  Expects {expectedHint}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              onClick={() => {
                                setSingleRiderUploadId(slot.id);
                                singleRiderFitInputRef.current?.click();
                              }}
                              title={`Upload or drop ${expectedHint} for ${slot.name}`}
                              className="rounded border border-white/10 bg-[#20242B] px-1.5 py-1 text-[10px] font-medium text-slate-200 hover:border-[#E5731B]/70 hover:text-white"
                            >
                              {linkedFile ? 'Swap' : '.FIT/.GPX'}
                            </button>
                            {!isLead && (
                              <button
                                onClick={() => promoteRiderToLead(slot.id)}
                                title="Set as Lead Rider (#1)"
                                className="rounded p-1 text-slate-400 hover:bg-[#E5731B]/20 hover:text-[#FDBA74]"
                              >
                                <Crown className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              onClick={() => moveRosterRider(idx, -1)}
                              disabled={idx === 0}
                              title="Move up"
                              className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-25"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => moveRosterRider(idx, 1)}
                              disabled={idx === pelotonRoster.length - 1}
                              title="Move down"
                              className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-25"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => removeRosterRider(slot.id)}
                              title="Remove rider"
                              className="rounded p-1 text-slate-500 hover:text-rose-400"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-white/10 bg-[#111317] px-3 py-2.5 text-[11px] text-slate-400">
                    No riders added yet. Type your peloton names above (e.g. <span className="font-mono text-slate-200">Balo, Tunde, Chidi, Sola</span>) or drop <span className="font-mono text-slate-200">Balo.FITT</span> / <span className="font-mono text-slate-200">Balo.gpx</span> files here to auto-populate the roster.
                  </div>
                )}
              </div>

              {/* Optional Multi-Cam & Multi-Rider Preloads: Rear-Cam PiP + Ghost PR + Group Ride FITs */}
              <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#181B20] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-white">
                      Optional Multi-Cam &amp; Extra .FIT/.GPX Preloads
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Add a synced Rear-Cam PiP overlay, a Ghost PR file, or teammates&apos; .FIT/.GPX files for a live Group Ride Leaderboard.
                    </p>
                  </div>
                </div>

                {extraFitError && (
                  <p className="text-xs text-rose-400">{extraFitError}</p>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* 1. Rear-Camera Clip (Synced PiP) */}
                  <div className="flex flex-col justify-between rounded-md border border-white/[0.07] bg-[#111317] p-3">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                          <Camera className="h-3.5 w-3.5 text-[#F59E0B]" />
                          Rear-Cam PiP
                        </span>
                        {rearCamConfig && (
                          <button
                            onClick={() => {
                              setRearCamFile(null);
                              setRearCamConfig(null);
                              setRearCamNeedsTranscode(false);
                            }}
                            className="text-[10px] text-slate-400 hover:text-rose-300"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {probingRearCam ? (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-300">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F59E0B]" />
                          Syncing rear camera...
                        </div>
                      ) : rearCamConfig ? (
                        <div className="mt-2 space-y-2">
                          <div className="truncate text-[11px] font-medium text-amber-200">
                            {rearCamConfig.name}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <select
                              value={rearCamConfig.corner}
                              onChange={(e) =>
                                setRearCamConfig((prev) =>
                                  prev ? { ...prev, corner: e.target.value as PipCorner } : prev
                                )
                              }
                              className="rounded border border-white/10 bg-[#181B20] px-1.5 py-1 text-slate-200"
                            >
                              <option value="bottom-right">Bottom Right</option>
                              <option value="top-right">Top Right</option>
                              <option value="top-left">Top Left</option>
                              <option value="bottom-left">Bottom Left</option>
                            </select>
                            <label className="flex items-center justify-between gap-1 rounded border border-white/10 bg-[#181B20] px-1.5 py-1 text-slate-300">
                              <span>Size</span>
                              <span className="font-mono tabular-nums">{rearCamConfig.sizePct}%</span>
                            </label>
                          </div>
                          <input
                            type="range"
                            min={18}
                            max={38}
                            value={rearCamConfig.sizePct}
                            onChange={(e) =>
                              setRearCamConfig((prev) =>
                                prev ? { ...prev, sizePct: Number(e.target.value) } : prev
                              )
                            }
                            className="w-full accent-[#F59E0B]"
                          />
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <label className="flex cursor-pointer items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={rearCamConfig.mirrorHorizontal}
                                onChange={(e) =>
                                  setRearCamConfig((prev) =>
                                    prev ? { ...prev, mirrorHorizontal: e.target.checked } : prev
                                  )
                                }
                                className="h-3 w-3 accent-[#F59E0B]"
                              />
                              Mirror rear view
                            </label>
                            <span className="font-mono tabular-nums">
                              {rearCamConfig.syncOffsetMs >= 0 ? '+' : ''}
                              {(rearCamConfig.syncOffsetMs / 1000).toFixed(1)}s sync
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
                          Synced saddle/rear camera Picture-in-Picture window.
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => rearCamInputRef.current?.click()}
                      className="mt-2.5 flex w-full items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#F59E0B]/60"
                    >
                      <Plus className="h-3 w-3 text-[#F59E0B]" />
                      {rearCamConfig ? 'Replace Rear Clip' : 'Add Rear-Cam Clip'}
                    </button>
                  </div>

                  {/* 2. Ghost PR Comparison (.FIT / .GPX) */}
                  <div className="flex flex-col justify-between rounded-md border border-white/[0.07] bg-[#111317] p-3">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                          <Flag className="h-3.5 w-3.5 text-emerald-400" />
                          Ghost PR File
                        </span>
                        {ghostRide && (
                          <button
                            onClick={() => {
                              setGhostRide(null);
                              setGhostFileName(null);
                            }}
                            className="text-[10px] text-slate-400 hover:text-rose-300"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {parsingGhost ? (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-300">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                          Parsing Ghost PR...
                        </div>
                      ) : ghostRide ? (
                        <div className="mt-2 space-y-1">
                          <div className="truncate text-[11px] font-medium text-emerald-300">
                            {ghostFileName || ghostRide.name}
                          </div>
                          <div className="font-mono text-[10px] tabular-nums text-slate-400">
                            {isImp
                              ? `${(ghostRide.summary.totalDistanceKm * 0.621371).toFixed(1)} mi`
                              : `${ghostRide.summary.totalDistanceKm.toFixed(1)} km`}{' '}
                            · {formatRideClock(ghostRide.summary.durationSec)} ·{' '}
                            {Math.round(ghostRide.summary.avgPowerW)}W avg
                          </div>
                          <div className="text-[10px] text-emerald-400/90">
                            Live Ghost PR +/- time delta enabled
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
                          Compare live against a prior attempt or PR `.FIT`/`.GPX` file.
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => ghostFitInputRef.current?.click()}
                      className="mt-2.5 flex w-full items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] py-1.5 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                    >
                      <Plus className="h-3 w-3 text-emerald-400" />
                      {ghostRide ? 'Replace Ghost PR' : 'Add Ghost .FIT/.GPX'}
                    </button>
                  </div>

                  {/* 3. Multi-Rider Group Leaderboard (.FIT / .GPX) */}
                  <div className="flex flex-col justify-between rounded-md border border-white/[0.07] bg-[#111317] p-3">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                          <Users className="h-3.5 w-3.5 text-[#38BDF8]" />
                          Group Ride FITs
                        </span>
                        {extraGroupRiders.length > 0 && (
                          <span className="font-mono text-[10px] tabular-nums text-sky-300">
                            +{extraGroupRiders.length} rider{extraGroupRiders.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      {parsingGroupRiders ? (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-300">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#38BDF8]" />
                          Syncing teammate FITs...
                        </div>
                      ) : extraGroupRiders.length > 0 ? (
                        <div className="mt-2 max-h-24 space-y-1.5 overflow-y-auto pr-0.5">
                          {extraGroupRiders.map((gr) => (
                            <div
                              key={gr.id}
                              className="flex items-center gap-1.5 rounded bg-[#181B20] px-2 py-1 text-[10px]"
                            >
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: gr.color }}
                              />
                              <input
                                value={gr.name}
                                onChange={(e) =>
                                  setExtraGroupRiders((prev) =>
                                    prev.map((x) =>
                                      x.id === gr.id ? { ...x, name: e.target.value } : x
                                    )
                                  )
                                }
                                className="min-w-0 flex-1 bg-transparent text-slate-100 focus:outline-none"
                              />
                              <span className="shrink-0 font-mono tabular-nums text-slate-400">
                                {Math.round(gr.telemetry?.summary.avgPowerW ?? 0)}W
                              </span>
                              <button
                                onClick={() =>
                                  setExtraGroupRiders((prev) => prev.filter((x) => x.id !== gr.id))
                                }
                                className="text-slate-500 hover:text-rose-300"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
                          Add teammates&apos; `.FIT`/`.GPX` files to power a live multi-rider leaderboard.
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => groupFitInputRef.current?.click()}
                      className="mt-2.5 flex w-full items-center justify-center gap-1 rounded border border-white/10 bg-[#20242B] py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#38BDF8]/60"
                    >
                      <Plus className="h-3 w-3 text-[#38BDF8]" />
                      {extraGroupRiders.length > 0 ? 'Add More Teammate FITs' : 'Add Teammate .FIT(s)'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Starting HUD Style */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Starting Telemetry HUD Style
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Switch among all 80 HUD styles anytime after creation
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {CURATED_HUD_STYLES.map((st) => {
                    const active = hudKeep.styleId === st.id;
                    return (
                      <button
                        key={st.id}
                        onClick={() =>
                          setHudKeep((prev) => ({
                            ...prev,
                            styleId: st.id,
                            accentColor: st.accent,
                          }))
                        }
                        className={`rounded-lg border p-2.5 text-left transition-colors ${
                          active
                            ? 'border-[#2563EB] bg-[#2563EB]/15'
                            : 'border-white/[0.08] bg-[#181B20] hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: st.accent }}
                          />
                          <span className="truncate text-xs font-semibold text-white">
                            {st.name}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] leading-snug text-slate-400">
                          {st.tagline}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ===================== STEP 2: QUICK VIDEO MIX ===================== */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Clapperboard className="h-4 w-4 text-[#3B82F6]" />
                    Quick Video Mix from Shared .FIT Telemetry
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Pick a pacing preset and transition pack. Each clip keeps its own exact timestamp inside your shared .FIT ride.
                  </p>
                </div>
                <button
                  onClick={() => videoInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-white/25 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Clips
                </button>
              </div>

              {/* Mix Presets */}
              <div className="space-y-2">
                <div className="text-[11px] font-medium text-slate-400">Mix Pacing Preset</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {MIX_PRESETS.map((p) => {
                    const active = mixPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() => handleApplyMixPreset(p.id)}
                        className={`rounded-lg border p-2.5 text-left transition-colors ${
                          active
                            ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                            : 'border-white/[0.08] bg-[#181B20] text-slate-200 hover:border-white/20'
                        }`}
                      >
                        <div className="text-xs font-semibold">{p.label}</div>
                        <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                          {p.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Transition Pack */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-slate-400">Transition Pack:</span>
                {TRANSITION_PACKS.map((tp) => {
                  const active = transitionPack === tp.id;
                  return (
                    <button
                      key={tp.id}
                      onClick={() => handleApplyTransitionPack(tp.id)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5731B] bg-[#E5731B]/15 text-white'
                          : 'border-white/10 bg-[#181B20] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {tp.label}
                    </button>
                  );
                })}
              </div>

              {/* Clip Sequence List */}
              {clips.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/15 bg-[#111317] p-8 text-center">
                  <p className="text-xs text-slate-400">
                    No video clips added yet. Add 1 or multiple clips recorded during your ride to assemble the mix.
                  </p>
                  <button
                    onClick={() => videoInputRef.current?.click()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Select Video Clips
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {clips.map((clip, idx) => {
                    const outSpan = Math.max(
                      0.5,
                      (clip.trimEndSec - clip.trimStartSec) / Math.max(0.25, clip.speedMultiplier)
                    );
                    const maxRideSec = ride ? Math.max(1, Math.floor(ride.summary.durationSec)) : 300;
                    const syncLabel =
                      clip.syncSource === 'gps'
                        ? 'GPS Route-Locked'
                        : clip.syncSource === 'anchor'
                        ? 'Offset-Synced'
                        : clip.syncSource === 'clock'
                        ? 'UTC Clock-Synced'
                        : clip.syncSource === 'peak'
                        ? 'FIT Peak-Aligned'
                        : clip.syncSource === 'manual'
                        ? 'Manual FIT Sync'
                        : 'Auto-Spread';

                    return (
                      <div
                        key={clip.id}
                        className={`rounded-lg border p-3 transition-opacity ${
                          clip.included
                            ? 'border-white/[0.09] bg-[#181B20]'
                            : 'border-white/[0.05] bg-[#111317] opacity-55'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={clip.included}
                              onChange={(e) => updateClip(clip.id, { included: e.target.checked })}
                              className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                            />
                            <span className="font-mono text-[11px] tabular-nums text-slate-500">
                              #{idx + 1}
                            </span>
                            <span className="truncate text-xs font-semibold text-white">
                              {clip.name}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                              {outSpan.toFixed(1)}s out · {syncLabel}
                              {clip.needsTranscode ? ' · Auto H.264' : ''}
                            </span>
                          </label>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => moveClip(idx, -1)}
                              disabled={idx === 0}
                              title="Move earlier"
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => moveClip(idx, 1)}
                              disabled={idx === clips.length - 1}
                              title="Move later"
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => removeClip(clip.id)}
                              title="Remove clip"
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {clip.included && (
                          <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-white/[0.06] pt-2.5 sm:grid-cols-12">
                            {/* Trim In / Out */}
                            <div className="flex items-center gap-1.5 sm:col-span-4">
                              <span className="text-[10px] text-slate-400">Trim</span>
                              <input
                                type="number"
                                min={0}
                                max={Math.max(0, clip.trimEndSec - 0.5)}
                                step={0.5}
                                value={clip.trimStartSec}
                                onChange={(e) =>
                                  updateClip(clip.id, {
                                    trimStartSec: Math.max(
                                      0,
                                      Math.min(clip.trimEndSec - 0.5, Number(e.target.value) || 0)
                                    ),
                                  })
                                }
                                className="w-16 rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono text-[11px] tabular-nums text-white"
                              />
                              <span className="text-[10px] text-slate-500">to</span>
                              <input
                                type="number"
                                min={clip.trimStartSec + 0.5}
                                max={clip.durationSec}
                                step={0.5}
                                value={clip.trimEndSec}
                                onChange={(e) =>
                                  updateClip(clip.id, {
                                    trimEndSec: Math.max(
                                      clip.trimStartSec + 0.5,
                                      Math.min(clip.durationSec, Number(e.target.value) || clip.durationSec)
                                    ),
                                  })
                                }
                                className="w-16 rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono text-[11px] tabular-nums text-white"
                              />
                              <button
                                onClick={() =>
                                  updateClip(clip.id, { trimStartSec: 0, trimEndSec: clip.durationSec })
                                }
                                className="text-[10px] font-medium text-[#93C5FD] hover:underline"
                              >
                                Full
                              </button>
                            </div>

                            {/* Speed */}
                            <div className="flex items-center gap-1.5 sm:col-span-2">
                              <span className="text-[10px] text-slate-400">Speed</span>
                              <select
                                value={clip.speedMultiplier}
                                onChange={(e) =>
                                  updateClip(clip.id, { speedMultiplier: Number(e.target.value) })
                                }
                                className="flex-1 rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono text-[11px] text-white"
                              >
                                {[0.5, 1, 1.5, 2, 3, 4].map((sp) => (
                                  <option key={sp} value={sp}>
                                    {sp}×
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Transition */}
                            <div className="flex items-center gap-1.5 sm:col-span-3">
                              <span className="text-[10px] text-slate-400">Next</span>
                              <select
                                value={clip.transitionOut}
                                onChange={(e) =>
                                  updateClip(clip.id, {
                                    transitionOut: e.target.value as TransitionType,
                                  })
                                }
                                disabled={idx === clips.length - 1}
                                className="flex-1 rounded border border-white/10 bg-[#111317] px-1.5 py-1 text-[11px] text-white disabled:opacity-40"
                              >
                                {TRANSITION_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Shared FIT Ride Timestamp */}
                            <div className="flex items-center gap-2 sm:col-span-3">
                              <span className="shrink-0 text-[10px] text-slate-400">FIT @</span>
                              <input
                                type="range"
                                min={0}
                                max={maxRideSec}
                                step={1}
                                value={Math.min(maxRideSec, Math.round(clip.rideStartSec))}
                                onChange={(e) =>
                                  updateClip(clip.id, {
                                    rideStartSec: Number(e.target.value),
                                    syncSource: 'manual',
                                  })
                                }
                                className="min-w-0 flex-1 accent-[#E5731B]"
                              />
                              <span className="w-12 shrink-0 text-right font-mono text-[11px] tabular-nums text-[#FDBA74]">
                                {formatRideClock(clip.rideStartSec)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ===================== STEP 3: PRELOADED FIT DATA (KEEP / REMOVE) ===================== */}
          {step === 3 && (
            <div className="space-y-5">
              {!ride ? (
                <div className="rounded-lg border border-dashed border-white/15 bg-[#111317] p-8 text-center">
                  <p className="text-xs text-slate-400">
                    Load a .FIT, .GPX, or .TCX file in Step 1 first to inspect detected climbs, sprints, peak callouts, and ride HUD modules.
                  </p>
                  <button
                    onClick={() => setStep(1)}
                    className="mt-3 rounded-md bg-[#E5731B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#cc6314]"
                  >
                    Go to Step 1
                  </button>
                </div>
              ) : (
                <>
                  {/* CLIMBS & SPRINTS */}
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <Mountain className="h-4 w-4 text-emerald-400" />
                          Detected Climbs &amp; Sprint Zones ({keptSegmentCount}/{segments.length} kept)
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Uncheck any segment to exclude it, or rename it directly before building your timeline.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          onClick={() =>
                            setSegments((prev) => prev.map((s) => ({ ...s, enabled: true })))
                          }
                          className="text-[#93C5FD] hover:underline"
                        >
                          Keep All
                        </button>
                        <span className="text-slate-600">·</span>
                        <button
                          onClick={() =>
                            setSegments((prev) => prev.map((s) => ({ ...s, enabled: false })))
                          }
                          className="text-slate-400 hover:text-white"
                        >
                          Remove All
                        </button>
                      </div>
                    </div>

                    {segments.length === 0 ? (
                      <div className="rounded-md border border-white/[0.07] bg-[#181B20] p-3 text-xs text-slate-400">
                        No steep climbs or high-speed sprints exceeded auto-detection thresholds in this ride. You can still add custom segments anytime inside the editor.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {segments.map((seg) => (
                          <div
                            key={seg.id}
                            className={`flex flex-wrap items-center gap-2.5 rounded-md border px-3 py-2 transition-opacity ${
                              seg.enabled
                                ? 'border-white/[0.08] bg-[#181B20]'
                                : 'border-white/[0.04] bg-[#111317] opacity-55'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={seg.enabled}
                              onChange={(e) =>
                                setSegments((prev) =>
                                  prev.map((s) =>
                                    s.id === seg.id ? { ...s, enabled: e.target.checked } : s
                                  )
                                )
                              }
                              className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                            />
                            <span
                              className={`w-12 shrink-0 text-[10px] font-bold uppercase tracking-wide ${
                                seg.kind === 'climb' ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {seg.kind}
                            </span>
                            <input
                              value={seg.name}
                              onChange={(e) =>
                                setSegments((prev) =>
                                  prev.map((s) =>
                                    s.id === seg.id ? { ...s, name: e.target.value } : s
                                  )
                                )
                              }
                              className="min-w-[180px] flex-1 rounded border border-white/10 bg-[#111317] px-2 py-1 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                            />
                            <span className="font-mono text-[11px] tabular-nums text-slate-400">
                              @ {formatRideClock(seg.rideStartSec)} ·{' '}
                              {seg.kind === 'climb'
                                ? `${
                                    isImp
                                      ? `${(seg.distanceKm * 0.621371).toFixed(2)} mi · +${Math.round(
                                          seg.elevationGainM * 3.28084
                                        )} ft`
                                      : `${seg.distanceKm.toFixed(2)} km · +${seg.elevationGainM} m`
                                  } · ${seg.avgGradePct.toFixed(1)}% avg`
                                : `${
                                    isImp
                                      ? `${(seg.peakSpeedKph * 0.621371).toFixed(1)} mph`
                                      : `${seg.peakSpeedKph.toFixed(1)} km/h`
                                  } · ${seg.peakPowerW} W`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <div className="border-t border-white/[0.07]" />

                  {/* PEAK HIGHLIGHT CALLOUTS */}
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <Flag className="h-4 w-4 text-[#F59E0B]" />
                          On-Screen Peak Callouts ({keptCalloutCount}/{callouts.length} kept)
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Choose which peak speed, peak power, steepest grade, or max HR text callouts appear on Track V2.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          onClick={() =>
                            setCallouts((prev) => prev.map((c) => ({ ...c, enabled: true })))
                          }
                          className="text-[#93C5FD] hover:underline"
                        >
                          Keep All
                        </button>
                        <span className="text-slate-600">·</span>
                        <button
                          onClick={() =>
                            setCallouts((prev) => prev.map((c) => ({ ...c, enabled: false })))
                          }
                          className="text-slate-400 hover:text-white"
                        >
                          Remove All
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {callouts.map((c) => (
                        <div
                          key={c.id}
                          className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 transition-opacity ${
                            c.enabled
                              ? 'border-white/[0.08] bg-[#181B20]'
                              : 'border-white/[0.04] bg-[#111317] opacity-55'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={c.enabled}
                            onChange={(e) =>
                              setCallouts((prev) =>
                                prev.map((x) =>
                                  x.id === c.id ? { ...x, enabled: e.target.checked } : x
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                          />
                          <input
                            value={c.title}
                            onChange={(e) =>
                              setCallouts((prev) =>
                                prev.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x))
                              )
                            }
                            className="w-40 rounded border border-white/10 bg-[#111317] px-2 py-1 text-xs font-semibold text-white focus:border-[#2563EB] focus:outline-none"
                          />
                          <input
                            value={c.subText}
                            onChange={(e) =>
                              setCallouts((prev) =>
                                prev.map((x) =>
                                  x.id === c.id ? { ...x, subText: e.target.value } : x
                                )
                              )
                            }
                            className="min-w-[160px] flex-1 rounded border border-white/10 bg-[#111317] px-2 py-1 text-xs text-slate-200 focus:border-[#2563EB] focus:outline-none"
                          />
                          <span className="font-mono text-[11px] tabular-nums text-slate-400">
                            @ {formatRideClock(c.rideTimeSec)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <div className="border-t border-white/[0.07]" />

                  {/* HUD MODULES & RIDER PROFILE */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Sliders className="h-4 w-4 text-[#38BDF8]" />
                        Preloaded HUD Modules &amp; Rider Profile
                      </h3>
                      <div className="flex items-center gap-3 text-xs">
                        <label className="flex items-center gap-1.5 text-slate-400">
                          Weight
                          <input
                            type="number"
                            min={40}
                            max={140}
                            value={hudKeep.riderWeightKg}
                            onChange={(e) =>
                              setHudKeep((prev) => ({
                                ...prev,
                                riderWeightKg: Math.max(40, Number(e.target.value) || 70),
                              }))
                            }
                            className="w-16 rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono text-xs tabular-nums text-white"
                          />
                          <span>kg</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-slate-400">
                          FTP
                          <input
                            type="number"
                            min={100}
                            max={550}
                            value={hudKeep.ftpWatts}
                            onChange={(e) =>
                              setHudKeep((prev) => ({
                                ...prev,
                                ftpWatts: Math.max(100, Number(e.target.value) || 280),
                              }))
                            }
                            className="w-16 rounded border border-white/10 bg-[#111317] px-2 py-1 font-mono text-xs tabular-nums text-white"
                          />
                          <span>W</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(
                        [
                          { key: 'showMap', label: 'Live GPS Route Map' },
                          { key: 'showElevation', label: 'Elevation Profile' },
                          { key: 'showPowerWkg', label: 'Power & W/kg Metric' },
                          { key: 'showGears', label: 'Di2 / AXS Gear Ratio' },
                          { key: 'showPowerBalance', label: 'L / R Power Balance' },
                          { key: 'showTemperature', label: 'Ambient Temperature' },
                          { key: 'showLapSplits', label: `FIT Lap Splits (${ride.laps.length})` },
                          { key: 'showLocationBadge', label: 'Passing Location Badge' },
                          { key: 'autoDetectLocationNames', label: 'Auto-Name Towns via GPS' },
                          { key: 'showSponsorPopups', label: 'FT Cycle Care Popups' },
                          { key: 'showPoweredBy', label: 'Powered by FT Badge' },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.key}
                          className="flex cursor-pointer items-center gap-2 rounded-md border border-white/[0.07] bg-[#181B20] px-2.5 py-2 text-xs text-slate-200 hover:border-white/20"
                        >
                          <input
                            type="checkbox"
                            checked={hudKeep[opt.key]}
                            onChange={(e) =>
                              setHudKeep((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                            }
                            className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                          />
                          <span className="truncate">{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </div>
          )}

          {/* ===================== STEP 4: INTRO, MVR & OUTRO ===================== */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Layers className="h-4 w-4 text-[#E5731B]" />
                    FIT-Generated Intro, Most Valuable Rider (MVR) &amp; Outro Cards
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    All figures below are pulled from your .FIT telemetry — edit any text, stat, duration, or toggle them off. You can also fine-tune them later in the studio.
                  </p>
                </div>
                {ride && (
                  <button
                    onClick={handleRegenerateCardsFromFit}
                    className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#20242B] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-white/25 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#E5731B]" />
                    Regenerate from FIT
                  </button>
                )}
              </div>

              {/* 1. INTRO SLATE (7s VELONG HIT INTRO + 12-RIDER ROSTER) */}
              <div className="rounded-lg border border-[#E5731B]/30 bg-[#181B20] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={introSlate.enabled}
                      onChange={(e) =>
                        setIntroSlate((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded accent-[#E5731B]"
                    />
                    Velong Community Hit Intro &amp; Peloton Roll-Call
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <select
                      value={introSlate.style ?? 'velong-hype'}
                      onChange={(e) =>
                        setIntroSlate((prev) => ({
                          ...prev,
                          style: e.target.value as 'velong-hype' | 'peloton-classic',
                        }))
                      }
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="velong-hype">Velong 72T Hit Intro</option>
                      <option value="peloton-classic">Classic Roll-Call</option>
                    </select>
                    <select
                      value={introSlate.soundMode ?? 'freewheel-drop'}
                      onChange={(e) =>
                        setIntroSlate((prev) => ({
                          ...prev,
                          soundMode: e.target.value as
                            | 'freewheel-drop'
                            | 'freewheel-pure'
                            | 'off',
                        }))
                      }
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="freewheel-drop">72T Buzz + Drop Beat</option>
                      <option value="freewheel-pure">Pure 72T Freewheel</option>
                      <option value="off">Silent</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      Duration
                      <input
                        type="number"
                        min={3}
                        max={12}
                        step={0.5}
                        value={introSlate.durationSec}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({
                            ...prev,
                            durationSec: Math.max(3, Math.min(12, Number(e.target.value) || 7)),
                          }))
                        }
                        className="w-14 rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono text-xs tabular-nums text-white"
                      />
                      s
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={introSlate.showFtSponsor}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({ ...prev, showFtSponsor: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                      />
                      FT Sponsor
                    </label>
                  </div>
                </div>

                {introSlate.enabled && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10px] text-slate-400">Ride Title</label>
                      <input
                        value={introSlate.rideTitle}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({ ...prev, rideTitle: e.target.value }))
                        }
                        className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-slate-400">
                        Club &amp; Rollout Date
                      </label>
                      <input
                        value={introSlate.dateLabel}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({ ...prev, dateLabel: e.target.value }))
                        }
                        className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-slate-400">
                        Route Stats Line (from FIT)
                      </label>
                      <input
                        value={introSlate.routeLabel}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({ ...prev, routeLabel: e.target.value }))
                        }
                        className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-slate-400">
                        Weather &amp; Effort Line (from FIT)
                      </label>
                      <input
                        value={introSlate.weatherLabel}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({ ...prev, weatherLabel: e.target.value }))
                        }
                        className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-slate-400">
                          Starting Peloton Roster ({pelotonRoster.length}/{MAX_PELOTON_RIDERS} riders — #1 is Lead Rider)
                        </label>
                        <button
                          onClick={() => setStep(1)}
                          className="text-[10px] font-medium text-[#FDBA74] hover:underline"
                        >
                          Manage .FITT Links in Step 1 →
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {pelotonRoster.map((slot, idx) => (
                          <span
                            key={slot.id}
                            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-semibold ${
                              idx === 0
                                ? 'border-[#E5731B]/70 bg-[#E5731B]/20 text-white'
                                : 'border-white/10 bg-[#111317] text-slate-200'
                            }`}
                          >
                            <span className="font-mono text-[9.5px] text-slate-400">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span>{slot.name}</span>
                            {idx === 0 && (
                              <span className="rounded bg-[#E5731B] px-1 text-[8.5px] font-bold text-[#080C16]">
                                LEAD
                              </span>
                            )}
                            <button
                              onClick={() => removeRosterRider(slot.id)}
                              className="text-slate-400 hover:text-rose-300"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                        {pelotonRoster.length < MAX_PELOTON_RIDERS && (
                          <div className="inline-flex items-center gap-1">
                            <input
                              value={newRiderName}
                              onChange={(e) => setNewRiderName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addRidersToRoster(newRiderName);
                                }
                              }}
                              placeholder="+ Add rider..."
                              className="w-32 rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-[#E5731B] focus:outline-none"
                            />
                            <button
                              onClick={() => addRidersToRoster(newRiderName)}
                              disabled={!newRiderName.trim()}
                              className="rounded bg-[#E5731B] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#cc6314] disabled:opacity-40"
                            >
                              Add
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. MOST VALUABLE RIDER (MVR) CARD */}
              <div className="rounded-lg border border-white/[0.08] bg-[#181B20] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={mvrCard.enabled}
                      onChange={(e) =>
                        setMvrCard((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                    />
                    <Award className="h-3.5 w-3.5 text-amber-400" />
                    Most Valuable Rider (MVR) Spotlight Card
                  </label>
                  <div className="flex items-center gap-3 text-xs">
                    <select
                      value={mvrCard.theme}
                      onChange={(e) =>
                        setMvrCard((prev) => ({
                          ...prev,
                          theme: e.target.value as MostValuableRiderConfig['theme'],
                        }))
                      }
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="velong">Velong Theme</option>
                      <option value="gold">Championship Gold</option>
                      <option value="ft-sponsor">FT Cycle Care</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      Duration
                      <input
                        type="number"
                        min={2}
                        max={8}
                        step={0.5}
                        value={mvrCard.durationSec}
                        onChange={(e) =>
                          setMvrCard((prev) => ({
                            ...prev,
                            durationSec: Math.max(2, Math.min(8, Number(e.target.value) || 4)),
                          }))
                        }
                        className="w-14 rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono text-xs tabular-nums text-white"
                      />
                      s
                    </label>
                  </div>
                </div>

                {mvrCard.enabled && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      {/* Rider Headshot */}
                      <div className="flex items-center gap-2.5 sm:col-span-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-[#111317]">
                          {mvrCard.photoDataUrl ? (
                            <img
                              src={mvrCard.photoDataUrl}
                              alt="MVR"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <User className="h-5 w-5 text-slate-500" />
                          )}
                        </div>
                        <div className="space-y-1">
                          <button
                            onClick={() => mvrPhotoInputRef.current?.click()}
                            className="rounded border border-white/15 bg-[#20242B] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-white/30"
                          >
                            {mvrCard.photoDataUrl ? 'Change Photo' : 'Upload Headshot'}
                          </button>
                          {mvrCard.photoDataUrl && (
                            <button
                              onClick={() => setMvrCard((prev) => ({ ...prev, photoDataUrl: null }))}
                              className="block text-[10px] text-slate-400 hover:text-rose-300"
                            >
                              Remove photo
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[10px] text-slate-400">Rider Name</label>
                        <input
                          value={mvrCard.riderName}
                          onChange={(e) =>
                            setMvrCard((prev) => ({ ...prev, riderName: e.target.value }))
                          }
                          className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[10px] text-slate-400">Award Title</label>
                        <input
                          value={mvrCard.awardTitle}
                          onChange={(e) =>
                            setMvrCard((prev) => ({ ...prev, awardTitle: e.target.value }))
                          }
                          className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] text-slate-400">Subtitle</label>
                      <input
                        value={mvrCard.subtitle}
                        onChange={(e) =>
                          setMvrCard((prev) => ({ ...prev, subtitle: e.target.value }))
                        }
                        className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>

                    {/* 3 Editable MVR Stat Pairs */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {(
                        [
                          { lk: 'stat1Label', vk: 'stat1Value', n: 1 },
                          { lk: 'stat2Label', vk: 'stat2Value', n: 2 },
                          { lk: 'stat3Label', vk: 'stat3Value', n: 3 },
                        ] as const
                      ).map((pair) => (
                        <div
                          key={pair.n}
                          className="rounded border border-white/[0.07] bg-[#111317] p-2 space-y-1"
                        >
                          <input
                            value={mvrCard[pair.lk]}
                            onChange={(e) =>
                              setMvrCard((prev) => ({ ...prev, [pair.lk]: e.target.value }))
                            }
                            className="w-full bg-transparent text-[10px] font-medium uppercase tracking-wide text-slate-400 focus:text-white focus:outline-none"
                          />
                          <input
                            value={mvrCard[pair.vk]}
                            onChange={(e) =>
                              setMvrCard((prev) => ({ ...prev, [pair.vk]: e.target.value }))
                            }
                            className="w-full bg-transparent font-mono text-xs font-semibold text-white focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. OUTRO SUMMARY CARD */}
              <div className="rounded-lg border border-white/[0.08] bg-[#181B20] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={outroCard.enabled}
                      onChange={(e) =>
                        setOutroCard((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                    />
                    Outro Ride Summary Card
                  </label>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <select
                      value={outroCard.theme}
                      onChange={(e) =>
                        setOutroCard((prev) => ({
                          ...prev,
                          theme: e.target.value as OutroCardConfig['theme'],
                        }))
                      }
                      className="rounded border border-white/10 bg-[#111317] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="velong">Velong Theme</option>
                      <option value="dark">Studio Dark</option>
                      <option value="ft-sponsor">FT Cycle Care</option>
                      <option value="gold">Championship Gold</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      Duration
                      <input
                        type="number"
                        min={2}
                        max={10}
                        step={0.5}
                        value={outroCard.durationSec}
                        onChange={(e) =>
                          setOutroCard((prev) => ({
                            ...prev,
                            durationSec: Math.max(2, Math.min(10, Number(e.target.value) || 4)),
                          }))
                        }
                        className="w-14 rounded border border-white/10 bg-[#111317] px-1.5 py-1 font-mono text-xs tabular-nums text-white"
                      />
                      s
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={outroCard.showRouteMap}
                        onChange={(e) =>
                          setOutroCard((prev) => ({ ...prev, showRouteMap: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                      />
                      Route Map
                    </label>
                  </div>
                </div>

                {outroCard.enabled && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-400">Card Title</label>
                        <input
                          value={outroCard.title}
                          onChange={(e) =>
                            setOutroCard((prev) => ({ ...prev, title: e.target.value }))
                          }
                          className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-400">Subtitle</label>
                        <input
                          value={outroCard.subtitle}
                          onChange={(e) =>
                            setOutroCard((prev) => ({ ...prev, subtitle: e.target.value }))
                          }
                          className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* 4 Editable Outro Stat Pairs */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { lk: 'stat1Label', vk: 'stat1Value', n: 1 },
                          { lk: 'stat2Label', vk: 'stat2Value', n: 2 },
                          { lk: 'stat3Label', vk: 'stat3Value', n: 3 },
                          { lk: 'stat4Label', vk: 'stat4Value', n: 4 },
                        ] as const
                      ).map((pair) => (
                        <div
                          key={pair.n}
                          className="rounded border border-white/[0.07] bg-[#111317] p-2 space-y-1"
                        >
                          <input
                            value={outroCard[pair.lk]}
                            onChange={(e) =>
                              setOutroCard((prev) => ({ ...prev, [pair.lk]: e.target.value }))
                            }
                            className="w-full bg-transparent text-[10px] font-medium uppercase tracking-wide text-slate-400 focus:text-white focus:outline-none"
                          />
                          <input
                            value={outroCard[pair.vk]}
                            onChange={(e) =>
                              setOutroCard((prev) => ({ ...prev, [pair.vk]: e.target.value }))
                            }
                            className="w-full bg-transparent font-mono text-xs font-semibold text-white focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#181B20] px-5 py-3">
          <div className="font-mono text-[11px] tabular-nums text-slate-400">
            {!ride && clips.length === 0
              ? 'Add a .FIT/.GPX file and at least 1 video clip to begin'
              : !ride
              ? `${includedClips.length} clip${includedClips.length === 1 ? '' : 's'} ready · Add .FIT/.GPX telemetry to preload stats`
              : includedClips.length === 0
              ? 'FIT ride preloaded · Add at least 1 video clip'
              : `${includedClips.length} clip${includedClips.length === 1 ? '' : 's'} · ${estimatedMixDurationSec.toFixed(
                  1
                )}s total · ${keptSegmentCount} segments · ${keptCalloutCount} callouts`}
          </div>

          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                onClick={() => setStep((s) => (s - 1) as WizardStep)}
                className="flex items-center gap-1 rounded-md border border-white/10 bg-[#20242B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-white/25 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            {step < 4 && (
              <button
                onClick={() => setStep((s) => (s + 1) as WizardStep)}
                className="flex items-center gap-1 rounded-md border border-white/10 bg-[#20242B] px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-white/25 whitespace-nowrap"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={handleBuildProject}
              disabled={!canBuild}
              className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Build Ride Project
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
