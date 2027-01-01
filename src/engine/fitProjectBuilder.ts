import { createDefaultWidgetOffsets } from './demoRide';
import { computeTimelinePlacements, syncAllClipsToRide } from './telemetryParser';
import type {
  AspectRatio,
  ClipCreationSource,
  ClipGpsPoint,
  ClipSyncSource,
  GroupRiderEntry,
  IntroSlateConfig,
  LocationWaypoint,
  MapLayerId,
  MostValuableRiderConfig,
  OutroCardConfig,
  RearCamPipConfig,
  RideTelemetry,
  SegmentZone,
  SponsorPopup,
  StudioProject,
  TextOverlay,
  TransitionType,
  UnitSystem,
  VideoClip,
} from '../types/studio';

export interface DetectedRideSegment {
  id: string;
  kind: 'climb' | 'sprint';
  name: string;
  categoryLabel: string;
  rideStartSec: number;
  rideEndSec: number;
  distanceKm: number;
  elevationGainM: number;
  avgGradePct: number;
  peakGradePct: number;
  peakSpeedKph: number;
  peakPowerW: number;
  enabled: boolean;
}

export interface DetectedCalloutCandidate {
  id: string;
  title: string;
  subText: string;
  rideTimeSec: number;
  color: string;
  enabled: boolean;
}

export interface WizardClipDraft {
  id: string;
  file: File;
  name: string;
  videoUrl: string;
  durationSec: number;
  creationEpochMs?: number;
  creationSource?: ClipCreationSource;
  gpsLat?: number;
  gpsLon?: number;
  gpsTrack?: ClipGpsPoint[];
  needsTranscode: boolean;
  included: boolean;
  trimStartSec: number;
  trimEndSec: number;
  speedMultiplier: number;
  rideStartSec: number;
  syncSource: ClipSyncSource;
  syncDetail?: string;
  gpsErrorM?: number;
  transitionOut: TransitionType;
}

export type QuickMixPreset =
  | 'chronological'
  | 'action-60'
  | 'action-90'
  | 'highlights'
  | 'timelapse-2x';

export type TransitionPackId =
  | 'bike-dynamic'
  | 'whip-pans'
  | 'speed-zooms'
  | 'clean-crossfade'
  | 'hard-cuts';

export interface HudKeepOptions {
  styleId: number;
  accentColor: string;
  mapLayer: MapLayerId;
  showMap: boolean;
  showElevation: boolean;
  showPowerWkg: boolean;
  showGears: boolean;
  showPowerBalance: boolean;
  showTemperature: boolean;
  showLapSplits: boolean;
  showLocationBadge: boolean;
  autoDetectLocationNames: boolean;
  showSponsorPopups: boolean;
  showPoweredBy: boolean;
  riderWeightKg: number;
  ftpWatts: number;
}

const TRANSITION_PACKS: Record<TransitionPackId, TransitionType[]> = {
  'bike-dynamic': ['whip-pan-left', 'speed-zoom-in', 'flash-shutter', 'whip-pan-right', 'film-burn'],
  'whip-pans': ['whip-pan-left', 'whip-pan-right'],
  'speed-zooms': ['speed-zoom-in', 'speed-zoom-out', 'zoom-dissolve'],
  'clean-crossfade': ['crossfade', 'luma-fade'],
  'hard-cuts': ['cut'],
};

export function formatRideClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function cleanRideTitleFromFilename(raw: string): string {
  const base = raw
    .replace(/\.(fitt|fit|gpx|tcx|mp4|mov|mkv|webm)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return 'Club Road Ride';
  return base
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * Extracts a clean rider name from a FIT/FITT/GPX filename (e.g. "Balo.FITT" -> "Balo").
 */
export function extractRiderNameFromFitFilename(filename: string): string {
  const base = filename
    .replace(/\.(fitt|fit|gpx|tcx)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return 'Rider';
  return base
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ')
    .slice(0, 26);
}

/**
 * Case-insensitive alphanumeric key for matching roster names ("Balo") to FIT/GPX filenames ("Balo.FITT", "Balo.gpx").
 */
export function normalizeRiderMatchKey(nameOrFilename: string): string {
  return nameOrFilename
    .replace(/\.(fitt|fit|gpx|tcx)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Matches a telemetry filename (.GPX, .FIT, .FITT, .TCX) against a list of peloton roster names.
 * Supports exact normalized matches ("Balo.gpx" -> "Balo") and whole-word/token matches
 * ("Balo_Sunday_Ride.gpx" or "Velong-Balo.gpx" -> "Balo"), preferring the longest match.
 */
export function findBestRosterMatchIndex(
  filenameOrName: string,
  rosterNames: string[]
): number {
  const stem = filenameOrName.replace(/\.(fitt|fit|gpx|tcx)$/i, '').trim();
  const fullKey = normalizeRiderMatchKey(stem);
  if (!fullKey) return -1;

  // 1. Exact normalized match (e.g. "Balo.gpx" === "Balo", "Balo_Jr.gpx" === "Balo Jr")
  const exactIdx = rosterNames.findIndex((name) => normalizeRiderMatchKey(name) === fullKey);
  if (exactIdx >= 0) return exactIdx;

  // 2. Token / phrase match (e.g. "Balo_Morning_Loop.gpx" or "2026-05-Balo.gpx" -> "Balo")
  const fileTokens = stem
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  let bestIdx = -1;
  let bestScore = 0;

  rosterNames.forEach((rawName, idx) => {
    const rKey = normalizeRiderMatchKey(rawName);
    if (rKey.length < 2) return;

    const rTokens = rawName
      .trim()
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    if (rTokens.length === 0) return;

    // Check contiguous token sequence match in filename
    let matched = false;
    if (rTokens.length <= fileTokens.length) {
      for (let i = 0; i <= fileTokens.length - rTokens.length; i++) {
        let allEqual = true;
        for (let j = 0; j < rTokens.length; j++) {
          if (fileTokens[i + j] !== rTokens[j]) {
            allEqual = false;
            break;
          }
        }
        if (allEqual) {
          matched = true;
          break;
        }
      }
    }

    // Fallback: filename starts with full normalized rider key (e.g. "Balo2026.gpx")
    if (!matched && rKey.length >= 3 && fullKey.startsWith(rKey)) {
      matched = true;
    }

    if (matched && rKey.length > bestScore) {
      bestScore = rKey.length;
      bestIdx = idx;
    }
  });

  return bestIdx;
}

function classifyClimbCategory(distanceKm: number, avgGradePct: number, gainM: number): string {
  const score = distanceKm * 1000 * Math.max(1, avgGradePct) * 0.01 + gainM * 1.2;
  if (gainM >= 600 || score >= 800) return 'Cat HC';
  if (gainM >= 350 || score >= 480) return 'Cat 1';
  if (gainM >= 200 || score >= 280) return 'Cat 2';
  if (gainM >= 100 || score >= 150) return 'Cat 3';
  if (gainM >= 45 || score >= 75) return 'Cat 4';
  return 'Power Ramp';
}

/**
 * Automatically detects climbs and sprint attacks directly from real .FIT / .GPX telemetry samples.
 */
export function detectClimbsAndSprints(ride: RideTelemetry): DetectedRideSegment[] {
  const samples = ride.samples;
  if (samples.length < 6) return [];

  const results: DetectedRideSegment[] = [];
  const totalDur = Math.max(1, ride.summary.durationSec);

  // 1. Climb detection (adaptive threshold for hilly vs alpine rides)
  const detectClimbsWithThreshold = (minGradePct: number, minGainM: number, minDurationSec: number) => {
    const found: DetectedRideSegment[] = [];
    let startIdx = -1;
    let dipCount = 0;

    for (let i = 0; i < samples.length; i++) {
      const g = samples[i].gradePct;
      if (g >= minGradePct) {
        if (startIdx < 0) startIdx = i;
        dipCount = 0;
      } else if (startIdx >= 0) {
        dipCount++;
        const elapsedSinceStart = samples[i].timeSec - samples[startIdx].timeSec;
        const allowDip = g > 0.5 && dipCount <= 4;
        if (!allowDip || i === samples.length - 1) {
          const endIdx = Math.max(startIdx, i - dipCount);
          const s0 = samples[startIdx];
          const s1 = samples[endIdx];
          const dur = s1.timeSec - s0.timeSec;
          const dist = Math.max(0.02, s1.distanceKm - s0.distanceKm);
          const gain = Math.max(0, s1.elevationM - s0.elevationM);

          if (dur >= minDurationSec && gain >= minGainM && elapsedSinceStart > 0) {
            let sumG = 0;
            let peakG = 0;
            let peakW = 0;
            let peakSpd = 0;
            const count = Math.max(1, endIdx - startIdx + 1);
            for (let k = startIdx; k <= endIdx; k++) {
              sumG += samples[k].gradePct;
              if (samples[k].gradePct > peakG) peakG = samples[k].gradePct;
              if (samples[k].powerW > peakW) peakW = samples[k].powerW;
              if (samples[k].speedKph > peakSpd) peakSpd = samples[k].speedKph;
            }
            const avgGrade = Number((sumG / count).toFixed(1));
            const cat = classifyClimbCategory(dist, avgGrade, gain);
            found.push({
              id: `fit-climb-${found.length + 1}-${Math.round(s0.timeSec)}`,
              kind: 'climb',
              name: `Climb #${found.length + 1} · ${cat}`,
              categoryLabel: cat,
              rideStartSec: Number(s0.timeSec.toFixed(1)),
              rideEndSec: Number(s1.timeSec.toFixed(1)),
              distanceKm: Number(dist.toFixed(2)),
              elevationGainM: Math.round(gain),
              avgGradePct: avgGrade,
              peakGradePct: Number(peakG.toFixed(1)),
              peakSpeedKph: Number(peakSpd.toFixed(1)),
              peakPowerW: Math.round(peakW),
              enabled: true,
            });
          }
          startIdx = -1;
          dipCount = 0;
        }
      }
    }
    return found;
  };

  let climbs = detectClimbsWithThreshold(3.0, Math.min(25, Math.max(8, ride.summary.totalElevationGainM * 0.08)), Math.min(18, totalDur * 0.08));
  if (climbs.length === 0) {
    climbs = detectClimbsWithThreshold(1.8, Math.min(10, Math.max(3, ride.summary.totalElevationGainM * 0.05)), Math.min(10, totalDur * 0.06));
  }
  // Keep top 5 climbs sorted by elevation gain, then re-ordered chronologically
  climbs = climbs
    .sort((a, b) => b.elevationGainM - a.elevationGainM)
    .slice(0, 5)
    .sort((a, b) => a.rideStartSec - b.rideStartSec)
    .map((c, idx) => ({
      ...c,
      name: `Climb #${idx + 1} · ${c.categoryLabel} (${c.avgGradePct.toFixed(1)}%)`,
    }));

  results.push(...climbs);

  // 2. Sprint / Attack detection (speed or power surge)
  const spdThresh = Math.max(ride.summary.avgSpeedKph * 1.24, 34);
  const pwrThresh = Math.max(ride.summary.avgPowerW * 1.45, 320);
  const sprints: DetectedRideSegment[] = [];
  let sStart = -1;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const isSurging = s.speedKph >= spdThresh || s.powerW >= pwrThresh;
    if (isSurging) {
      if (sStart < 0) sStart = i;
    } else if (sStart >= 0 || (i === samples.length - 1 && sStart >= 0)) {
      const endIdx = i === samples.length - 1 ? i : i - 1;
      const a = samples[sStart];
      const b = samples[endIdx];
      const dur = b.timeSec - a.timeSec;
      if (dur >= Math.min(6, totalDur * 0.05)) {
        let peakSpd = 0;
        let peakW = 0;
        for (let k = sStart; k <= endIdx; k++) {
          if (samples[k].speedKph > peakSpd) peakSpd = samples[k].speedKph;
          if (samples[k].powerW > peakW) peakW = samples[k].powerW;
        }
        sprints.push({
          id: `fit-sprint-${sprints.length + 1}-${Math.round(a.timeSec)}`,
          kind: 'sprint',
          name: `Sprint Attack #${sprints.length + 1}`,
          categoryLabel: peakW >= pwrThresh ? 'Power Surge' : 'Fast Sprint',
          rideStartSec: Number(a.timeSec.toFixed(1)),
          rideEndSec: Number(b.timeSec.toFixed(1)),
          distanceKm: Number(Math.max(0.05, b.distanceKm - a.distanceKm).toFixed(2)),
          elevationGainM: Math.max(0, Math.round(b.elevationM - a.elevationM)),
          avgGradePct: 0,
          peakGradePct: 0,
          peakSpeedKph: Number(peakSpd.toFixed(1)),
          peakPowerW: Math.round(peakW),
          enabled: true,
        });
      }
      sStart = -1;
    }
  }

  const topSprints = sprints
    .sort((a, b) => b.peakSpeedKph + b.peakPowerW * 0.05 - (a.peakSpeedKph + a.peakPowerW * 0.05))
    .slice(0, 4)
    .sort((a, b) => a.rideStartSec - b.rideStartSec)
    .map((sp, idx) => ({
      ...sp,
      name: `Sprint Zone #${idx + 1} · ${sp.peakSpeedKph.toFixed(0)} km/h`,
    }));

  results.push(...topSprints);
  return results.sort((a, b) => a.rideStartSec - b.rideStartSec);
}

/**
 * Generates editable on-screen text callout candidates from FIT highlight peaks.
 */
export function detectCalloutCandidates(
  ride: RideTelemetry,
  units: UnitSystem
): DetectedCalloutCandidate[] {
  const isImp = units === 'imperial';
  return ride.highlights.map((h, idx) => {
    let subText = h.valueText;
    if (h.type === 'top-speed' && isImp) {
      const mph = (ride.summary.maxSpeedKph * 0.621371).toFixed(1);
      subText = `${mph} mph Peak Speed`;
    }
    return {
      id: `callout-${h.id}-${idx}`,
      title: h.label.toUpperCase(),
      subText,
      rideTimeSec: h.rideTimeSec,
      color: h.color,
      enabled: idx < 3, // Enable top 3 by default so screen stays clean
    };
  });
}

function getAverageTempC(ride: RideTelemetry): number | null {
  const temps = ride.samples
    .map((s) => s.temperatureC)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  if (temps.length === 0) return null;
  const avg = temps.reduce((a, b) => a + b, 0) / temps.length;
  return Math.round(avg);
}

/**
 * Auto-generates an editable Intro Slate directly from real FIT telemetry.
 */
export function generateIntroFromFit(
  ride: RideTelemetry,
  projectName: string,
  units: UnitSystem,
  clubLabel = 'VELONG COMMUNITY',
  roster?: string[]
): IntroSlateConfig {
  const isImp = units === 'imperial';
  const distText = isImp
    ? `${(ride.summary.totalDistanceKm * 0.621371).toFixed(1)} MI`
    : `${ride.summary.totalDistanceKm.toFixed(1)} KM`;
  const gainText = isImp
    ? `+${Math.round(ride.summary.totalElevationGainM * 3.28084).toLocaleString()} FT`
    : `+${Math.round(ride.summary.totalElevationGainM).toLocaleString()} M`;
  const maxAltText = isImp
    ? `${Math.round(ride.bounds.maxEle * 3.28084).toLocaleString()} FT PEAK`
    : `${Math.round(ride.bounds.maxEle).toLocaleString()} M PEAK`;
  const avgSpdText = isImp
    ? `${(ride.summary.avgSpeedKph * 0.621371).toFixed(1)} MPH AVG`
    : `${ride.summary.avgSpeedKph.toFixed(1)} KM/H AVG`;

  let dateStr = 'RIDE SESSION';
  if (ride.startEpochMs) {
    try {
      const dt = new Date(ride.startEpochMs);
      const dayPart = dt
        .toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
        .toUpperCase();
      const timePart = dt
        .toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
        .toUpperCase();
      dateStr = `${dayPart} · ${timePart} ROLLOUT`;
    } catch {
      dateStr = 'CLUB ROLLOUT';
    }
  }

  const avgTempC = getAverageTempC(ride);
  const tempLabel =
    avgTempC !== null
      ? isImp
        ? `${Math.round((avgTempC * 9) / 5 + 32)}°F`
        : `${avgTempC}°C`
      : null;

  const weatherParts = [
    tempLabel,
    avgSpdText,
    ride.summary.avgPowerW > 0 ? `${Math.round(ride.summary.avgPowerW)}W AVG` : null,
  ].filter(Boolean);

  return {
    enabled: true,
    durationSec: 7,
    rideTitle: projectName.toUpperCase(),
    dateLabel: `${clubLabel} · ${dateStr}`,
    routeLabel: `${distText} · ${gainText} · ${maxAltText}`,
    weatherLabel: weatherParts.join(' · '),
    roster: roster && roster.length > 0 ? roster.slice(0, 12) : ['VELONG PELOTON'],
    showFtSponsor: true,
    style: 'velong-hype',
    soundMode: 'freewheel-drop',
  };
}

/**
 * Auto-generates an editable Most Valuable Rider (MVR) Card directly from real FIT telemetry.
 */
export function generateMvrFromFit(
  ride: RideTelemetry,
  riderName: string,
  weightKg: number,
  units: UnitSystem,
  photoDataUrl: string | null = null
): MostValuableRiderConfig {
  const isImp = units === 'imperial';
  const safeWeight = Math.max(40, weightKg || 70);
  const wkg = (ride.summary.avgPowerW / safeWeight).toFixed(2);
  const topSpeed = isImp
    ? `${(ride.summary.maxSpeedKph * 0.621371).toFixed(1)} mph`
    : `${ride.summary.maxSpeedKph.toFixed(1)} km/h`;
  const distStr = isImp
    ? `${(ride.summary.totalDistanceKm * 0.621371).toFixed(1)} MI`
    : `${ride.summary.totalDistanceKm.toFixed(1)} KM`;

  return {
    enabled: true,
    clubLabel: 'VELONG COMMUNITY',
    awardTitle: 'MOST VALUABLE RIDER',
    riderName: (riderName.trim() || 'VELONG RIDER').toUpperCase(),
    subtitle: `VELONG COMMUNITY · ${distStr} RIDE STANDOUT`,
    photoDataUrl,
    stat1Label: 'PEAK POWER',
    stat1Value: `${Math.round(ride.summary.maxPowerW)} W`,
    stat2Label: 'TOP SPEED',
    stat2Value: topSpeed,
    stat3Label: ride.summary.avgPowerW > 0 ? 'AVG EFFORT' : 'MAX HR',
    stat3Value:
      ride.summary.avgPowerW > 0
        ? `${wkg} W/kg`
        : `${Math.round(ride.summary.maxHrBpm)} bpm`,
    durationSec: 4,
    theme: 'velong',
    showSponsorPlate: true,
    footerText: 'PRESENTED BY FT CYCLE CARE  ·  VELONG CLUB',
  };
}

/**
 * Auto-generates an editable Outro Summary Card directly from real FIT telemetry.
 */
export function generateOutroFromFit(
  ride: RideTelemetry,
  projectName: string,
  units: UnitSystem
): OutroCardConfig {
  const isImp = units === 'imperial';
  const distVal = isImp
    ? `${(ride.summary.totalDistanceKm * 0.621371).toFixed(1)} mi`
    : `${ride.summary.totalDistanceKm.toFixed(1)} km`;
  const gainVal = isImp
    ? `+${Math.round(ride.summary.totalElevationGainM * 3.28084).toLocaleString()} ft`
    : `+${Math.round(ride.summary.totalElevationGainM).toLocaleString()} m`;
  const spdVal = isImp
    ? `${(ride.summary.avgSpeedKph * 0.621371).toFixed(1)} / ${(ride.summary.maxSpeedKph * 0.621371).toFixed(1)} mph`
    : `${ride.summary.avgSpeedKph.toFixed(1)} / ${ride.summary.maxSpeedKph.toFixed(1)} km/h`;
  const pwrVal = `${Math.round(ride.summary.avgPowerW)} / ${Math.round(ride.summary.maxPowerW)} W`;

  let subtitle = 'VELONG COMMUNITY · RIDE RECAP';
  if (ride.startEpochMs) {
    try {
      const dt = new Date(ride.startEpochMs);
      subtitle = `VELONG COMMUNITY · ${dt
        .toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
        .toUpperCase()}`;
    } catch {
      // keep default
    }
  }

  return {
    enabled: true,
    durationSec: 4,
    kickerLabel: 'RIDE SUMMARY',
    title: projectName.toUpperCase(),
    subtitle,
    theme: 'velong',
    showRouteMap: true,
    showPoweredByBadge: true,
    footerText: 'VELONG COMMUNITY  ·  POWERED BY FT CYCLE CARE',
    stat1Label: 'DISTANCE',
    stat1Value: distVal,
    stat2Label: 'ELEVATION GAIN',
    stat2Value: gainVal,
    stat3Label: 'AVG / MAX SPEED',
    stat3Value: spdVal,
    stat4Label: 'AVG / PEAK POWER',
    stat4Value: pwrVal,
  };
}

/**
 * Aligns multiple clips against one shared FIT file & applies Quick Video Mix pacing/transitions.
 */
export function applyQuickMixPreset(
  clips: WizardClipDraft[],
  ride: RideTelemetry | null,
  preset: QuickMixPreset,
  transitionPack: TransitionPackId
): WizardClipDraft[] {
  if (clips.length === 0) return [];
  const transitions = TRANSITION_PACKS[transitionPack];
  const rideDur = ride ? Math.max(1, ride.summary.durationSec) : 60;

  // Sort chronologically by camera UTC timestamp if available in chronological/action presets
  const ordered = [...clips];
  if (preset === 'chronological') {
    ordered.sort((a, b) => {
      if (a.creationEpochMs && b.creationEpochMs) return a.creationEpochMs - b.creationEpochMs;
      return a.name.localeCompare(b.name);
    });
  }

  const includedCount = Math.max(1, ordered.filter((c) => c.included).length);
  const peakTimes = ride
    ? [
        ...ride.highlights.map((h) => h.rideTimeSec),
        ...detectClimbsAndSprints(ride).map((s) => s.rideStartSec),
      ].sort((a, b) => a - b)
    : [];

  // Build trimmed drafts first so syncAllClipsToRide accounts for exact trimStartSec on every clip
  let activeIdx = 0;
  const preTrimmed = ordered.map((clip, rawIdx) => {
    const trans =
      rawIdx === ordered.length - 1
        ? 'cut'
        : transitions[rawIdx % transitions.length];

    if (!clip.included) {
      return { ...clip, transitionOut: trans };
    }

    activeIdx++;
    const dur = Math.max(1, clip.durationSec);
    let trimStart = 0;
    let trimEnd = dur;
    let speed = 1;

    if (preset === 'action-60' || preset === 'action-90') {
      const targetTotal = preset === 'action-60' ? 60 : 90;
      const sliceTarget = Math.max(4, Math.min(dur, targetTotal / includedCount));
      if (dur > sliceTarget + 1) {
        trimStart = Number(((dur - sliceTarget) * 0.45).toFixed(1));
        trimEnd = Number((trimStart + sliceTarget).toFixed(1));
      }
    } else if (preset === 'highlights') {
      const sliceTarget = Math.max(5, Math.min(dur, 12));
      if (dur > sliceTarget + 1) {
        trimStart = Number(((dur - sliceTarget) * 0.4).toFixed(1));
        trimEnd = Number((trimStart + sliceTarget).toFixed(1));
      }
    } else if (preset === 'timelapse-2x') {
      speed = 2;
    }

    return {
      ...clip,
      trimStartSec: trimStart,
      trimEndSec: trimEnd,
      speedMultiplier: speed,
      transitionOut: trans,
    };
  });

  if (!ride) {
    return preTrimmed;
  }

  // Run the full Telemetry Overlay multi-clip sync engine (GPS trajectory + continuous camera offset + UTC/TZ clock)
  const tempVideoClips: VideoClip[] = preTrimmed.map((c) => ({
    id: c.id,
    name: c.name,
    sourceType: 'file',
    videoUrl: c.videoUrl,
    creationEpochMs: c.creationEpochMs,
    creationSource: c.creationSource,
    gpsLat: c.gpsLat,
    gpsLon: c.gpsLon,
    gpsTrack: c.gpsTrack,
    sourceDurationSec: c.durationSec,
    trimStartSec: c.trimStartSec,
    trimEndSec: Math.max(c.trimStartSec + 0.5, c.trimEndSec),
    rideStartSec: c.syncSource === 'manual' ? c.rideStartSec : undefined,
    syncSource: c.syncSource === 'manual' ? 'manual' : undefined,
    speedMultiplier: c.speedMultiplier,
    colorLook: 'original',
    stabilize: false,
    transitionOut: c.transitionOut,
    transitionDurationSec: 0.6,
    volume: 0.9,
  }));

  const synced = syncAllClipsToRide(tempVideoClips, ride, {
    preserveManual: true,
    timestampMode: 'auto',
  });
  const syncedById = new Map(synced.clips.map((c) => [c.id, c]));

  let incIdx = 0;
  return preTrimmed.map((clip) => {
    if (!clip.included) return clip;
    const idx = incIdx++;
    const dur = Math.max(1, clip.durationSec);
    const matched = syncedById.get(clip.id);

    let rideStartSec = matched?.rideStartSec ?? 0;
    let syncSource: WizardClipDraft['syncSource'] = matched?.syncSource ?? 'spread';
    const syncDetail = matched?.syncDetail;
    const gpsErrorM = matched?.gpsErrorM;

    if (syncSource === 'spread') {
      if (preset === 'highlights' && peakTimes.length > 0) {
        const targetPeak = peakTimes[idx % peakTimes.length];
        rideStartSec = Math.max(0, Math.min(Math.max(0, rideDur - 2), targetPeak - 2));
        syncSource = 'peak';
      } else if (includedCount === 1) {
        rideStartSec = 0;
      } else {
        const span = Math.max(0, rideDur - Math.min(dur, rideDur * 0.3));
        rideStartSec = Number(((idx / Math.max(1, includedCount - 1)) * span).toFixed(1));
      }
    }

    return {
      ...clip,
      rideStartSec: Number(rideStartSec.toFixed(1)),
      syncSource,
      syncDetail,
      gpsErrorM,
    };
  });
}

/**
 * Maps a FIT ride timestamp onto the assembled multi-clip timeline, returning null if outside kept clips.
 */
function findTimelineTimeForRideSec(
  rideSec: number,
  placements: ReturnType<typeof computeTimelinePlacements>['placements']
): number | null {
  for (const p of placements) {
    if (rideSec >= p.rideStartSec - 2 && rideSec <= p.rideEndSec + 2) {
      const clamped = Math.max(p.rideStartSec, Math.min(p.rideEndSec, rideSec));
      return p.timelineStartSec + (clamped - p.rideStartSec) / Math.max(0.25, p.clip.speedMultiplier);
    }
  }
  return null;
}

/**
 * Builds location waypoints along the assembled timeline directly from FIT GPS samples (no Demo names).
 */
export function buildWaypointsFromRide(
  ride: RideTelemetry,
  clips: VideoClip[],
  units: UnitSystem
): LocationWaypoint[] {
  const { placements, totalDurationSec } = computeTimelinePlacements(clips);
  const isImp = units === 'imperial';
  const count = Math.min(5, Math.max(2, placements.length + 1));
  const waypoints: LocationWaypoint[] = [];

  for (let i = 0; i < count; i++) {
    const frac = i / Math.max(1, count - 1);
    const tlSec = Number((frac * Math.max(1, totalDurationSec - 2)).toFixed(1));
    // Find nearest ride sample for this timeline point
    let rideSec = frac * ride.summary.durationSec;
    for (const p of placements) {
      if (tlSec >= p.timelineStartSec && tlSec <= p.timelineEndSec) {
        rideSec = p.rideStartSec + (tlSec - p.timelineStartSec) * p.clip.speedMultiplier;
        break;
      }
    }
    const sample =
      ride.samples.find((s) => s.timeSec >= rideSec) ??
      ride.samples[ride.samples.length - 1];

    const distStr = isImp
      ? `MI ${(sample.distanceKm * 0.621371).toFixed(1)}`
      : `KM ${sample.distanceKm.toFixed(1)}`;
    const altStr = isImp
      ? `${Math.round(sample.elevationM * 3.28084)} ft`
      : `${Math.round(sample.elevationM)} m`;
    const areaName =
      i === 0
        ? 'Ride Rollout'
        : i === count - 1
        ? 'Final Stretch'
        : sample.gradePct >= 3.5
        ? `Climbing · ${sample.gradePct.toFixed(1)}%`
        : sample.gradePct <= -3.5
        ? `Fast Descent · ${sample.gradePct.toFixed(1)}%`
        : `Route Sector ${i + 1}`;

    waypoints.push({
      id: `wp-fit-${i + 1}`,
      timeSec: tlSec,
      areaName,
      subArea: `${distStr} · ${altStr}`,
    });
  }

  return waypoints;
}

export interface AssembleProjectParams {
  projectName: string;
  aspectRatio: AspectRatio;
  units: UnitSystem;
  ride: RideTelemetry;
  clips: WizardClipDraft[];
  segments: DetectedRideSegment[];
  callouts: DetectedCalloutCandidate[];
  introSlate: IntroSlateConfig;
  mvrCard: MostValuableRiderConfig;
  outroCard: OutroCardConfig;
  hudKeep: HudKeepOptions;
  musicFile?: { name: string; url: string } | null;
  rearCam?: RearCamPipConfig | null;
  hasGhostRide?: boolean;
  extraGroupRiders?: GroupRiderEntry[];
}

/**
 * Assembles a 100% clean, ready-to-edit StudioProject from real video clips + FIT telemetry,
 * with zero demo leftovers and all kept segments, callouts, intro, MVR, and outro preloaded.
 */
export function assembleNewRideProject(params: AssembleProjectParams): StudioProject {
  const {
    projectName,
    aspectRatio,
    units,
    ride,
    clips,
    segments,
    callouts,
    introSlate,
    mvrCard,
    outroCard,
    hudKeep,
    musicFile,
    rearCam,
    hasGhostRide = false,
    extraGroupRiders = [],
  } = params;

  const activeDrafts = clips.filter((c) => c.included);
  const finalClips: VideoClip[] = activeDrafts.map((c, idx) => ({
    id: c.id,
    name: c.name,
    sourceType: 'file',
    videoUrl: c.videoUrl,
    creationEpochMs: c.creationEpochMs,
    creationSource: c.creationSource,
    gpsLat: c.gpsLat,
    gpsLon: c.gpsLon,
    gpsTrack: c.gpsTrack,
    sourceDurationSec: c.durationSec,
    trimStartSec: c.trimStartSec,
    trimEndSec: Math.max(c.trimStartSec + 0.5, c.trimEndSec),
    rideStartSec: c.rideStartSec,
    syncSource: c.syncSource,
    syncDetail: c.syncDetail,
    gpsErrorM: c.gpsErrorM,
    speedMultiplier: c.speedMultiplier,
    colorLook: 'original',
    stabilize: false,
    transitionOut: idx === activeDrafts.length - 1 ? 'cut' : c.transitionOut,
    transitionDurationSec: c.transitionOut === 'cut' ? 0.4 : 0.65,
    transitionEasing: 'snappy',
    transitionIntensity: 1.0,
    transitionAlignment: 'center',
    volume: 0.9,
  }));

  const { placements, totalDurationSec } = computeTimelinePlacements(finalClips);

  // Map kept FIT segments (climbs & sprints) onto the assembled timeline
  const keptSegments: SegmentZone[] = [];
  const enabledSegments = segments.filter((s) => s.enabled);
  enabledSegments.forEach((seg, idx) => {
    const mappedStart = findTimelineTimeForRideSec(seg.rideStartSec, placements);
    const mappedEnd = findTimelineTimeForRideSec(seg.rideEndSec, placements);

    let startSec: number;
    let endSec: number;
    if (mappedStart !== null) {
      startSec = Number(mappedStart.toFixed(1));
      const span =
        mappedEnd !== null && mappedEnd > mappedStart + 1.5
          ? mappedEnd - mappedStart
          : Math.min(14, Math.max(4, seg.rideEndSec - seg.rideStartSec));
      endSec = Number(Math.min(totalDurationSec, startSec + span).toFixed(1));
    } else {
      // Spread kept FIT segment proportionately across timeline if outside clip clocks
      const frac = Math.max(0, Math.min(0.85, seg.rideStartSec / Math.max(1, ride.summary.durationSec)));
      startSec = Number((frac * totalDurationSec).toFixed(1));
      endSec = Number(
        Math.min(totalDurationSec, startSec + Math.min(12, Math.max(4, totalDurationSec / (enabledSegments.length + 1)))).toFixed(1)
      );
    }

    if (endSec > startSec + 1) {
      keptSegments.push({
        id: `seg-${idx + 1}-${Date.now().toString(36)}`,
        name: seg.name,
        kind: seg.kind,
        startTimeSec: startSec,
        endTimeSec: endSec,
        targetPrSec: Number((endSec - startSec + 1.5).toFixed(1)),
      });
    }
  });

  // Map kept FIT peak callouts into editable TextOverlays
  const textOverlays: TextOverlay[] = [];
  const enabledCallouts = callouts.filter((c) => c.enabled);
  enabledCallouts.forEach((c, idx) => {
    const mapped = findTimelineTimeForRideSec(c.rideTimeSec, placements);
    const startSec =
      mapped !== null
        ? Number(Math.max(0.5, Math.min(totalDurationSec - 3, mapped - 1)).toFixed(1))
        : Number(
            Math.max(
              1,
              Math.min(
                totalDurationSec - 3.5,
                (c.rideTimeSec / Math.max(1, ride.summary.durationSec)) * totalDurationSec
              )
            ).toFixed(1)
          );
    const endSec = Number(Math.min(totalDurationSec, startSec + 4.5).toFixed(1));
    if (endSec > startSec + 1) {
      textOverlays.push({
        id: `txt-fit-${idx + 1}-${Date.now().toString(36)}`,
        text: c.title,
        subText: c.subText,
        startTimeSec: startSec,
        endTimeSec: endSec,
        x: 0.05,
        y: 0.09,
        fontFamily: 'Barlow Condensed',
        fontWeight: 700,
        fontSize: 40,
        color: c.color || '#FFFFFF',
        backdrop: 'frosted',
        align: 'left',
        fadeInSec: 0.35,
        fadeOutSec: 0.45,
      });
    }
  });

  const locationWaypoints = hudKeep.showLocationBadge
    ? buildWaypointsFromRide(ride, finalClips, units)
    : [];

  const sponsorPopups: SponsorPopup[] = hudKeep.showSponsorPopups
    ? [
        {
          id: `sp-fit-1`,
          timeSec: Number(Math.min(totalDurationSec * 0.25, Math.max(4, totalDurationSec * 0.2)).toFixed(1)),
          durationSec: 4,
          sponsorName: 'FT CYCLE CARE',
          headline: 'PRECISION DRIVETRAIN & BIKE SPA',
          subline: 'RIDE TO CARE · OFFICIAL VELONG PARTNER',
          accentColor: '#288FD4',
          showFtLogo: true,
        },
      ]
    : [];

  const widgets = createDefaultWidgetOffsets();
  widgets.map.visible = hudKeep.showMap;
  widgets.elevation.visible = hudKeep.showElevation;
  widgets.power.visible = hudKeep.showPowerWkg;
  widgets.lap.visible = hudKeep.showLapSplits;
  if (widgets.location) widgets.location.visible = hudKeep.showLocationBadge;
  if (widgets.poweredBy) widgets.poweredBy.visible = hudKeep.showPoweredBy;
  if (widgets.sponsor) widgets.sponsor.visible = hudKeep.showSponsorPopups;

  return {
    id: `proj-${Date.now().toString(36)}`,
    name: projectName.trim() || cleanRideTitleFromFilename(ride.name),
    updatedAt: new Date().toISOString(),
    aspectRatio,
    syncOffsetMs: 0,
    segments: keptSegments,
    hudFadeRanges: [],
    locationWaypoints,
    introSlate,
    mvrCard,
    outroCard,
    rearCam: rearCam ?? undefined,
    groupRiders: [
      {
        id: 'rider-primary',
        name:
          (introSlate.roster?.[0] && introSlate.roster[0] !== 'VELONG PELOTON'
            ? introSlate.roster[0]
            : mvrCard.riderName) || 'VELONG RIDER',
        tag: 'LEAD',
        color: hudKeep.accentColor,
        weightKg: hudKeep.riderWeightKg,
        isPrimary: true,
        powerOffsetPct: 0,
        speedOffsetKph: 0,
      },
      ...extraGroupRiders,
    ],
    sponsorPopups,
    clips: finalClips,
    overlayVideoClips: [],
    riderTrackers: [],
    textOverlays,
    graphicOverlays: [],
    extraAudioClips: [],
    audio: {
      a1Muted: false,
      a1Solo: false,
      a1Locked: false,
      a1Volume: 0.9,
      windNoiseReducer: 'light',
      a2Muted: !musicFile,
      a2Solo: false,
      a2Locked: false,
      a2Volume: 0.42,
      musicFadeInSec: 1.0,
      musicFadeOutSec: 2.0,
      musicName: musicFile?.name ?? null,
      musicUrl: musicFile?.url ?? null,
    },
    trackMeta: {
      v3Visible: true,
      v3Locked: false,
      v2Visible: true,
      v2Locked: false,
      v1Visible: true,
      v1Locked: false,
      t1Visible: true,
    },
    hud: {
      styleId: hudKeep.styleId,
      customStyleId: null,
      accentColor: hudKeep.accentColor,
      units,
      smoothingSec: 3,
      hudOpacity: 0.96,
      hudScale: 1.0,
      widgets,
      mapLayer: hudKeep.mapLayer,
      mapShape: 'square',
      mapOpacity: 0.92,
      mapZoom: 14,
      mapCameraMode: 'overview',
      routeColorMode: 'grade',
      privacyZoneMeters: 0,
      showGhostComparison: hasGhostRide,
      showVariaRadar: false,
      showLapSplits: hudKeep.showLapSplits,
      showOutroCard: outroCard.enabled,
      showSafeZone: false,
      ftpWatts: hudKeep.ftpWatts,
      riderWeightKg: hudKeep.riderWeightKg,
      cleanSensorGlitches: true,
      showWkg: hudKeep.showPowerWkg,
      showGearIndicator: hudKeep.showGears,
      showPowerBalance: hudKeep.showPowerBalance,
      showTemperature: hudKeep.showTemperature,
      showSegmentBanner: keptSegments.length > 0,
      showLocationBadge: hudKeep.showLocationBadge,
      locationDisplayMode: 'both',
      showLeaderboard: extraGroupRiders.length > 0,
      showSponsorPopups: hudKeep.showSponsorPopups,
    },
  };
}
