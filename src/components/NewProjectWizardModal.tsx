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
  formatRideClock,
  generateIntroFromFit,
  generateMvrFromFit,
  generateOutroFromFit,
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
    return {
      id,
      file,
      name: file.name,
      videoUrl,
      durationSec: 15,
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
    vid.preload = 'metadata';
    vid.muted = true;
    vid.playsInline = true;
    let settled = false;

    const finish = (durationSec: number, needsTranscode: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      vid.onloadedmetadata = null;
      vid.onerror = null;
      vid.removeAttribute('src');
      vid.load();
      resolve({ durationSec, needsTranscode });
    };

    const timer = window.setTimeout(() => finish(15, true), 2600);
    vid.onerror = () => finish(15, true);
    vid.onloadedmetadata = () => {
      const dur = Number.isFinite(vid.duration) && vid.duration > 0.5 ? vid.duration : 15;
      const audioOnlyHevc = vid.videoWidth === 0;
      finish(Number(dur.toFixed(1)), audioOnlyHevc);
    };
    vid.src = videoUrl;
  });

  const creationEpochMs = await readVideoCreationEpochMs(file, probe.durationSec);

  return {
    id,
    file,
    name: file.name,
    videoUrl,
    durationSec: probe.durationSec,
    creationEpochMs,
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
    durationSec: 3,
    rideTitle: 'CLUB ROAD RIDE',
    dateLabel: 'VELONG COMMUNITY · RIDE SESSION',
    routeLabel: '0.0 KM · +0 M',
    weatherLabel: '',
    roster: ['VELONG PELOTON'],
    showFtSponsor: true,
  });
  const [rosterInput, setRosterInput] = useState('VELONG PELOTON');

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

  // Reset step to 1 when re-opening fresh
  useEffect(() => {
    if (open) {
      setFitError(null);
    }
  }, [open]);

  const populateFromRide = (
    parsed: RideTelemetry,
    titleCandidate: string,
    targetUnits: UnitSystem,
    weightKg: number,
    existingPhoto: string | null,
    existingRiderName: string
  ) => {
    const cleanTitle = titleCandidate.trim() || cleanRideTitleFromFilename(parsed.name);
    setProjectName(cleanTitle);
    setSegments(detectClimbsAndSprints(parsed));
    setCallouts(detectCalloutCandidates(parsed, targetUnits));

    const nextIntro = generateIntroFromFit(parsed, cleanTitle, targetUnits);
    setIntroSlate(nextIntro);
    setRosterInput(nextIntro.roster.join(', '));

    setMvrCard(
      generateMvrFromFit(
        parsed,
        existingRiderName || 'VELONG RIDER',
        weightKg,
        targetUnits,
        existingPhoto
      )
    );
    setOutroCard(generateOutroFromFit(parsed, cleanTitle, targetUnits));
  };

  const handleLoadFitFile = async (file: File) => {
    setParsingFit(true);
    setFitError(null);
    try {
      const parsed = await parseTelemetryFile(file);
      setRide(parsed);
      setFitFileName(file.name);
      const title = projectName.trim() || cleanRideTitleFromFilename(file.name);
      populateFromRide(
        parsed,
        title,
        units,
        hudKeep.riderWeightKg,
        mvrCard.photoDataUrl,
        mvrCard.riderName
      );
      setClips((prev) =>
        prev.length > 0 ? applyQuickMixPreset(prev, parsed, mixPreset, transitionPack) : prev
      );
    } catch (err) {
      setFitError(
        err instanceof Error
          ? err.message
          : 'Could not read that telemetry file. Use Garmin/Wahoo .FIT, .GPX, or .TCX.'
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

  const handleAddGroupFitFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setParsingGroupRiders(true);
    setExtraFitError(null);
    const palette = ['#38BDF8', '#22C55E', '#A855F7', '#F43F5E', '#FACC15', '#14B8A6'];
    try {
      const parsedEntries: GroupRiderEntry[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const parsed = await parseTelemetryFile(file);
        const cleanName = cleanRideTitleFromFilename(file.name).slice(0, 22);
        const tag =
          cleanName
            .split(/\s+/)
            .map((w) => w[0]?.toUpperCase())
            .join('')
            .slice(0, 3) || 'FIT';
        const baseW = Math.max(120, ride?.summary.avgPowerW || 235);
        const mateW = Math.max(100, parsed.summary.avgPowerW || 220);
        const idx = extraGroupRiders.length + parsedEntries.length;
        parsedEntries.push({
          id: `gr-wiz-${Date.now().toString(36)}-${idx}`,
          name: cleanName || `Teammate ${idx + 1}`,
          tag,
          color: palette[idx % palette.length],
          weightKg: 70,
          powerOffsetPct: Number((((mateW - baseW) / baseW) * 100).toFixed(1)),
          speedOffsetKph: Number(
            ((parsed.summary.avgSpeedKph || 32) - (ride?.summary.avgSpeedKph || 32)).toFixed(1)
          ),
          telemetry: parsed,
        });
      }
      setExtraGroupRiders((prev) => [...prev, ...parsedEntries]);
    } catch (err) {
      setExtraFitError(
        err instanceof Error ? err.message : 'Could not parse one of the teammate .FIT/.GPX files.'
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
    const nextIntro = generateIntroFromFit(ride, title, units);
    setIntroSlate((prev) => ({ ...nextIntro, enabled: prev.enabled, durationSec: prev.durationSec }));
    setRosterInput(nextIntro.roster.join(', '));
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

    const finalIntro: IntroSlateConfig = {
      ...introSlate,
      roster: rosterInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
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
          accept=".fit,.gpx,.tcx,.FIT,.GPX,.TCX"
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
          accept=".fit,.gpx,.tcx,.FIT,.GPX,.TCX"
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
          accept=".fit,.gpx,.tcx,.FIT,.GPX,.TCX"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleAddGroupFitFiles(e.target.files);
            }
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
                        Ride Telemetry (.FIT / .GPX / .TCX)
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
                          Preloaded {segments.length} climbs/sprints, {callouts.length} peak callouts, Intro, MVR &amp; Outro.
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                        Drop or choose your Garmin, Wahoo, Hammerhead, or Strava file. All ride stats, climbs, sprints, laps, and cards preload automatically.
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
                      {ride ? 'Replace .FIT / .GPX File' : 'Select .FIT / .GPX / .TCX File'}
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
                      clip.syncSource === 'clock'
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

              {/* 1. INTRO SLATE */}
              <div className="rounded-lg border border-white/[0.08] bg-[#181B20] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={introSlate.enabled}
                      onChange={(e) =>
                        setIntroSlate((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                    />
                    Intro Opening Slate
                  </label>
                  <div className="flex items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5 text-slate-400">
                      Duration
                      <input
                        type="number"
                        min={2}
                        max={8}
                        step={0.5}
                        value={introSlate.durationSec}
                        onChange={(e) =>
                          setIntroSlate((prev) => ({
                            ...prev,
                            durationSec: Math.max(2, Math.min(8, Number(e.target.value) || 3)),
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
                      FT Sponsor Strip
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
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[10px] text-slate-400">
                        Starting Rider Roster (comma-separated)
                      </label>
                      <input
                        value={rosterInput}
                        onChange={(e) => setRosterInput(e.target.value)}
                        placeholder="e.g. Alex M., Sam R., Velong Peloton"
                        className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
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
