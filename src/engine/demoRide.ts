import { buildRideTelemetry } from './telemetryParser';
import type {
  RideTelemetry,
  StudioProject,
  TelemetrySample,
  WidgetOffsets,
} from '../types/studio';

export const DEMO_SCENE_IMAGES = {
  'alpine-climb': '/src/assets/images/demo_alpine_climb_1798157959355.jpg',
  'peloton-sprint': '/src/assets/images/demo_peloton_sprint_1798157960052.jpg',
  'switchback-descent': '/src/assets/images/demo_switchback_descent_1798157961161.jpg',
} as const;

export function createDefaultWidgetOffsets(): WidgetOffsets {
  return {
    speed: { dx: 0, dy: 0, scale: 1, visible: true },
    power: { dx: 0, dy: 0, scale: 1, visible: true },
    hr: { dx: 0, dy: 0, scale: 1, visible: true },
    cadence: { dx: 0, dy: 0, scale: 1, visible: true },
    elevation: { dx: 0, dy: 0, scale: 1, visible: true },
    map: { dx: 0, dy: 0, scale: 1, visible: true },
    lap: { dx: 0, dy: 0, scale: 1, visible: true },
    ghost: { dx: 0, dy: 0, scale: 1, visible: true },
    segment: { dx: 0, dy: 0, scale: 1, visible: true },
    proStrip: { dx: 0, dy: 0, scale: 1, visible: true },
    location: { dx: 0, dy: 0, scale: 1, visible: true },
    leaderboard: { dx: 0, dy: 0, scale: 1, visible: true },
    sponsor: { dx: 0, dy: 0, scale: 1, visible: true },
    poweredBy: { dx: 0, dy: 0, scale: 1, visible: true },
  };
}

/**
 * Generates a realistic 48-second showcase road cycling telemetry track over Passo dello Stelvio
 * with Shimano Di2 12-speed gears, dual-sided L/R power balance, ambient alpine temperature,
 * and Garmin Varia radar approaching traffic.
 */
export function createDemoRideTelemetry(isGhost = false): RideTelemetry {
  const totalSec = 48;
  const stepSec = 0.25;
  const count = Math.floor(totalSec / stepSec) + 1;
  const samples: Partial<TelemetrySample>[] = [];

  const baseLat = 46.5284;
  const baseLon = 10.4532;
  let distKm = 0;
  let elevationM = 2140;
  const demoStartEpochMs = Date.UTC(2026, 6, 14, 7, 15, 0);

  for (let i = 0; i < count; i++) {
    const t = i * stepSec;
    const progress = t / totalSec;

    const hairpinAngle = progress * Math.PI * 5.2;
    const lat = baseLat + progress * 0.022 + Math.sin(hairpinAngle) * 0.0024;
    const lon = baseLon + progress * 0.028 + Math.cos(hairpinAngle) * 0.0031;

    let speedKph = 24;
    let gradePct = 7.4;
    let powerW = 310;
    let heartRateBpm = 166;
    let cadenceRpm = 84;
    let lapIndex = 1;
    let variaCars = 0;
    let variaApproachKph = 0;
    let variaDistanceM = 0;
    let frontGearTeeth = 36;
    let rearGearTeeth = 27;
    let gearIndex = 2;
    let leftRightBalancePct = 49.4;
    let temperatureC = 11.2;

    if (t < 18) {
      // Clip 1: Alpine Pass Climb (steep 7% - 11.4% hairpin climb)
      const p = t / 18;
      gradePct = 7.2 + Math.sin(p * Math.PI * 2.4) * 2.6 + (p > 0.55 && p < 0.78 ? 2.4 : 0);
      speedKph = 20.5 - (gradePct - 7.5) * 1.15 + Math.sin(t * 0.7) * 1.2;
      powerW = 315 + gradePct * 12 + Math.sin(t * 1.1) * 22;
      heartRateBpm = 162 + p * 18 + Math.sin(t * 0.4) * 2;
      cadenceRpm = 79 + Math.cos(t * 0.8) * 5;
      lapIndex = 1;
      frontGearTeeth = 36;
      if (gradePct > 9.8) {
        rearGearTeeth = 30;
        gearIndex = 1;
      } else if (gradePct > 8.0) {
        rearGearTeeth = 27;
        gearIndex = 2;
      } else {
        rearGearTeeth = 24;
        gearIndex = 3;
      }
      leftRightBalancePct = 48.6 + Math.sin(t * 0.45) * 1.1;
      temperatureC = 11.4 - p * 3.8; // Drops from 11.4°C to 7.6°C near summit

      if (t >= 6.5 && t <= 10.5) {
        variaCars = 1;
        variaDistanceM = Math.max(8, Math.round(135 - ((t - 6.5) / 4) * 127));
        variaApproachKph = 58;
      }
    } else if (t < 33) {
      // Clip 2: Valley Peloton Tempo & Sprint Attack!
      const p = (t - 18) / 15;
      const inSprint = t >= 23.5 && t <= 29.5;
      gradePct = 0.6 + Math.sin(p * Math.PI * 2) * 1.4;
      speedKph = inSprint
        ? 44 + Math.sin(((t - 23.5) / 6) * Math.PI) * 14.5
        : 39.5 + Math.sin(t * 0.9) * 2.5;
      powerW = inSprint
        ? 490 + Math.sin(((t - 23.5) / 6) * Math.PI) * 245
        : 275 + Math.sin(t * 1.3) * 25;
      heartRateBpm = inSprint
        ? 179 + Math.sin(((t - 23.5) / 6) * Math.PI) * 11
        : 168 + p * 8;
      cadenceRpm = inSprint ? 104 + Math.sin(t * 2) * 6 : 92 + Math.cos(t) * 4;
      lapIndex = 2;
      frontGearTeeth = 52;
      if (inSprint && speedKph > 52) {
        rearGearTeeth = 12;
        gearIndex = 11;
      } else if (inSprint) {
        rearGearTeeth = 13;
        gearIndex = 10;
      } else {
        rearGearTeeth = 15;
        gearIndex = 8;
      }
      leftRightBalancePct = inSprint
        ? 51.4 + Math.sin(t * 0.9) * 1.2
        : 49.8 + Math.cos(t * 0.5) * 0.8;
      temperatureC = 14.6 + p * 1.2;

      if (t >= 19.5 && t <= 22.8) {
        variaCars = 2;
        variaDistanceM = Math.max(6, Math.round(125 - ((t - 19.5) / 3.3) * 119));
        variaApproachKph = 72;
      }
    } else {
      // Clip 3: Golden-Hour Alpine Switchback Descent (fast 55 - 71.8 km/h!)
      const p = (t - 33) / 15;
      gradePct = -6.8 - Math.sin(p * Math.PI * 1.5) * 2.4;
      speedKph = 54 + Math.sin(p * Math.PI * 0.92) * 17.8 + Math.cos(t * 1.2) * 2.2;
      powerW = p < 0.25 ? 210 : 85 + Math.max(0, Math.sin(t * 1.5)) * 120;
      heartRateBpm = 166 - p * 22 + Math.sin(t * 0.5) * 3;
      cadenceRpm = speedKph > 62 ? 0 : 72 + Math.sin(t) * 8;
      lapIndex = 3;
      frontGearTeeth = 52;
      rearGearTeeth = speedKph > 60 ? 11 : 12;
      gearIndex = speedKph > 60 ? 12 : 11;
      leftRightBalancePct = 50.0;
      temperatureC = 10.2 + p * 5.8;

      if (t >= 39 && t <= 42) {
        variaCars = 1;
        variaDistanceM = Math.max(10, Math.round(140 - ((t - 39) / 3) * 130));
        variaApproachKph = 84;
      }
    }

    if (isGhost) {
      const ghostFactor = t < 24 ? 1.045 : 0.94;
      speedKph *= ghostFactor;
      powerW *= ghostFactor;
    }

    if (i > 0) {
      const stepDistKm = (speedKph / 3600) * stepSec;
      distKm += stepDistKm;
      elevationM += stepDistKm * 1000 * (gradePct / 100);
    }

    samples.push({
      timeSec: t,
      lat,
      lon,
      speedKph: Number(speedKph.toFixed(1)),
      elevationM: Number(elevationM.toFixed(1)),
      gradePct: Number(gradePct.toFixed(1)),
      powerW: Math.round(powerW),
      heartRateBpm: Math.round(heartRateBpm),
      cadenceRpm: Math.round(cadenceRpm),
      distanceKm: Number(distKm.toFixed(4)),
      vam: gradePct > 0.5 ? Math.round(speedKph * 1000 * (gradePct / 100) * 0.88) : 0,
      lapIndex,
      variaCars,
      variaApproachKph,
      variaDistanceM,
      frontGearTeeth,
      rearGearTeeth,
      gearIndex,
      leftRightBalancePct: Number(leftRightBalancePct.toFixed(1)),
      temperatureC: Number(temperatureC.toFixed(1)),
    });
  }

  return buildRideTelemetry(
    isGhost ? 'Stelvio_PR_Ghost_2025.fit' : 'Passo_Stelvio_Road_Session.fit',
    'DEMO',
    samples,
    undefined,
    demoStartEpochMs
  );
}

export function createInitialDemoProject(): StudioProject {
  const demoStartEpochMs = Date.UTC(2026, 6, 14, 7, 15, 0);
  return {
    id: 'demo-stelvio-road-ride',
    name: 'Passo Stelvio — Morning Road Session',
    updatedAt: new Date().toISOString(),
    aspectRatio: '16:9',
    syncOffsetMs: 0,
    rearCam: {
      enabled: false,
      sourceType: 'demo',
      name: 'RearCam_Peloton_Demo.mp4',
      demoImageUrl: DEMO_SCENE_IMAGES['peloton-sprint'],
      syncOffsetMs: 0,
      corner: 'bottom-right',
      sizePct: 24,
      mirrorHorizontal: true,
    },
    segments: [
      {
        id: 'seg-climb-1',
        name: 'Passo Stelvio Ramp · Cat HC',
        kind: 'climb',
        startTimeSec: 1.5,
        endTimeSec: 17.5,
        targetPrSec: 16.8,
      },
      {
        id: 'seg-sprint-2',
        name: 'Valley Peloton Sprint Zone',
        kind: 'sprint',
        startTimeSec: 23.0,
        endTimeSec: 30.5,
        targetPrSec: 8.1,
      },
    ],
    hudFadeRanges: [],
    clips: [
      {
        id: 'clip-1',
        name: 'Cam1_Alpine_Climb_4K.mp4',
        sourceType: 'demo',
        demoScene: 'alpine-climb',
        demoImageUrl: DEMO_SCENE_IMAGES['alpine-climb'],
        creationEpochMs: demoStartEpochMs,
        sourceDurationSec: 18,
        trimStartSec: 0,
        trimEndSec: 18,
        speedMultiplier: 1,
        colorLook: 'alpine-crisp',
        stabilize: true,
        transitionOut: 'whip-pan-left',
        transitionDurationSec: 0.55,
        transitionEasing: 'snappy',
        transitionIntensity: 1.0,
        transitionAlignment: 'center',
        volume: 0.85,
      },
      {
        id: 'clip-2',
        name: 'Cam2_Valley_Peloton_Sprint.mov',
        sourceType: 'demo',
        demoScene: 'peloton-sprint',
        demoImageUrl: DEMO_SCENE_IMAGES['peloton-sprint'],
        creationEpochMs: demoStartEpochMs + 18_000,
        sourceDurationSec: 15,
        trimStartSec: 0,
        trimEndSec: 15,
        speedMultiplier: 1,
        colorLook: 'clean-daylight',
        stabilize: false,
        transitionOut: 'film-burn',
        transitionDurationSec: 0.85,
        transitionEasing: 'smooth',
        transitionIntensity: 1.05,
        transitionAlignment: 'center',
        volume: 0.85,
      },
      {
        id: 'clip-3',
        name: 'Cam3_Switchback_Descent_60fps.mp4',
        sourceType: 'demo',
        demoScene: 'switchback-descent',
        demoImageUrl: DEMO_SCENE_IMAGES['switchback-descent'],
        creationEpochMs: demoStartEpochMs + 33_000,
        sourceDurationSec: 15,
        trimStartSec: 0,
        trimEndSec: 15,
        speedMultiplier: 1,
        colorLook: 'golden-hour',
        stabilize: true,
        transitionOut: 'cut',
        transitionDurationSec: 0.5,
        volume: 0.85,
      },
    ],
    riderTrackers: [
      {
        id: 'tracker-1',
        riderName: 'M. ROSSI',
        subLabel: 'LEAD',
        showLiveMetrics: true,
        startTimeSec: 1.5,
        endTimeSec: 16.5,
        color: '#F59E0B',
        pointerLength: 48,
        dotStyle: 'ring',
        pillOpacity: 0.88,
        smoothing: 0.7,
        keyframes: [
          { timeSec: 1.5, x: 0.7, y: 0.34 },
          { timeSec: 9.0, x: 0.725, y: 0.315 },
          { timeSec: 16.5, x: 0.695, y: 0.33 },
        ],
      },
      {
        id: 'tracker-2',
        riderName: 'L. VERDI',
        subLabel: 'SPRINTER',
        showLiveMetrics: true,
        startTimeSec: 19.0,
        endTimeSec: 32.0,
        color: '#2563EB',
        pointerLength: 46,
        dotStyle: 'ring',
        pillOpacity: 0.88,
        smoothing: 0.7,
        keyframes: [
          { timeSec: 19.0, x: 0.31, y: 0.31 },
          { timeSec: 25.5, x: 0.335, y: 0.285 },
          { timeSec: 32.0, x: 0.305, y: 0.3 },
        ],
      },
    ],
    textOverlays: [
      {
        id: 'text-1',
        text: 'PASSO DELLO STELVIO',
        subText: '2,758 m · Category HC Climb',
        startTimeSec: 0.8,
        endTimeSec: 6.5,
        x: 0.05,
        y: 0.08,
        fontFamily: 'Barlow Condensed',
        fontWeight: 700,
        fontSize: 42,
        color: '#FFFFFF',
        backdrop: 'shadow',
        align: 'left',
        fadeInSec: 0.4,
        fadeOutSec: 0.5,
      },
      {
        id: 'text-2',
        text: 'VALLEY SPRINT ATTACK',
        subText: '600W+ Threshold Surge',
        startTimeSec: 23.2,
        endTimeSec: 29.0,
        x: 0.05,
        y: 0.08,
        fontFamily: 'Barlow Condensed',
        fontWeight: 700,
        fontSize: 38,
        color: '#FDE68A',
        backdrop: 'frosted',
        align: 'left',
        fadeInSec: 0.3,
        fadeOutSec: 0.4,
      },
    ],
    audio: {
      a1Muted: false,
      a1Solo: false,
      a1Locked: false,
      a1Volume: 0.85,
      windNoiseReducer: 'light',
      a2Muted: false,
      a2Solo: false,
      a2Locked: false,
      a2Volume: 0.45,
      musicName: null,
      musicUrl: null,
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
    locationWaypoints: [
      { id: 'loc-1', timeSec: 0, areaName: 'Bormio Valley', subArea: 'KM 0.0 · Club Rollout' },
      { id: 'loc-2', timeSec: 12, areaName: 'Passo Stelvio · Tornante 24', subArea: '1,960 m · 8.4% Ramp' },
      { id: 'loc-3', timeSec: 25, areaName: 'Tibet High Ridge', subArea: '2,420 m · Valley Sprint' },
      { id: 'loc-4', timeSec: 36, areaName: 'Stelvio Summit Descent', subArea: '2,758 m · Fast Switchbacks' },
    ],
    mvrCard: {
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
      theme: 'velong',
      showSponsorPlate: true,
      footerText: 'PRESENTED BY FT CYCLE CARE  ·  VELONG CLUB',
    },
    outroCard: {
      enabled: true,
      durationSec: 4,
      kickerLabel: 'RIDE SUMMARY',
      title: '',
      subtitle: 'VELONG COMMUNITY · SUNDAY PELOTON',
      theme: 'velong',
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
    },
    introSlate: {
      enabled: true,
      durationSec: 7,
      rideTitle: 'PASSO DELLO STELVIO · SUNDAY PELOTON',
      dateLabel: 'VELONG COMMUNITY · 07:15 AM ROLLOUT',
      routeLabel: 'BORMIO → STELVIO SUMMIT · 2,758 M',
      weatherLabel: '11°C · CLEAR ALPINE MORNING',
      roster: ['M. ROSSI', 'L. VERDI', 'K. ADEYEMI', 'S. BENNETT'],
      showFtSponsor: true,
      style: 'velong-hype',
      soundMode: 'freewheel-drop',
    },
    groupRiders: [
      {
        id: 'rider-1',
        name: 'M. ROSSI',
        tag: 'VELONG',
        color: '#E5731B',
        weightKg: 70,
        isPrimary: true,
        powerOffsetPct: 0,
        speedOffsetKph: 0,
      },
      {
        id: 'rider-2',
        name: 'L. VERDI',
        tag: 'SPRINTER',
        color: '#38BDF8',
        weightKg: 73,
        powerOffsetPct: 3.5,
        speedOffsetKph: -0.4,
      },
      {
        id: 'rider-3',
        name: 'K. ADEYEMI',
        tag: 'CLIMBER',
        color: '#22C55E',
        weightKg: 66,
        powerOffsetPct: -2.0,
        speedOffsetKph: -1.1,
      },
      {
        id: 'rider-4',
        name: 'S. BENNETT',
        tag: 'DOMESTIQUE',
        color: '#FACC15',
        weightKg: 75,
        powerOffsetPct: -5.5,
        speedOffsetKph: -1.9,
      },
    ],
    sponsorPopups: [
      {
        id: 'sp-1',
        timeSec: 7.5,
        durationSec: 4.0,
        sponsorName: 'FT CYCLE CARE',
        headline: 'PRECISION DRIVETRAIN & BIKE SPA',
        subline: 'RIDE TO CARE · OFFICIAL VELONG PARTNER',
        accentColor: '#288FD4',
        showFtLogo: true,
      },
      {
        id: 'sp-2',
        timeSec: 25.0,
        durationSec: 4.0,
        sponsorName: 'FT CYCLE CARE',
        headline: 'RACE-READY TUNE-UPS & CERAMIC WAX',
        subline: 'BOOK YOUR NEXT SERVICE · RIDE TO CARE',
        accentColor: '#DE8B26',
        showFtLogo: true,
      },
    ],
    beatSync: {
      bpm: 124,
      beatTimesSec: Array.from({ length: 96 }, (_, i) => Number((i * (60 / 124)).toFixed(2))),
      dropTimesSec: [7.74, 15.48, 23.23, 30.97, 38.71],
      source: 'bpm',
    },
    hud: {
      styleId: 56, // Launch on Velong Pro Peloton Flagship
      accentColor: '#E5731B',
      units: 'metric',
      smoothingSec: 3,
      hudOpacity: 0.96,
      hudScale: 1.0,
      widgets: createDefaultWidgetOffsets(),
      mapLayer: 'velong-club-edition',
      mapShape: 'square',
      mapOpacity: 0.92,
      mapZoom: 14,
      mapCameraMode: 'overview',
      routeColorMode: 'grade',
      privacyZoneMeters: 0,
      showGhostComparison: true,
      showVariaRadar: false,
      showLapSplits: true,
      showOutroCard: true,
      showSafeZone: false,
      ftpWatts: 285,
      riderWeightKg: 70,
      cleanSensorGlitches: true,
      showWkg: true,
      showGearIndicator: true,
      showPowerBalance: true,
      showTemperature: true,
      showSegmentBanner: true,
      showLocationBadge: true,
      locationDisplayMode: 'both',
      showLeaderboard: true,
      showSponsorPopups: true,
    },
  };
}
