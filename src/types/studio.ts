export type AspectRatio = '16:9' | '9:16' | '4:5';
export type UnitSystem = 'metric' | 'imperial';
export type TimelineTool =
  | 'select'
  | 'ripple'
  | 'rate'
  | 'razor'
  | 'hand'
  | 'text'
  | 'tracker'
  | 'zoom';

export type TransitionEasing = 'smooth' | 'snappy' | 'linear' | 'bounce';
export type TransitionAlignment = 'center' | 'start' | 'end';

export type TransitionType =
  | 'cut'
  | 'whip-pan-left'
  | 'whip-pan-right'
  | 'speed-zoom-in'
  | 'speed-zoom-out'
  | 'spin-whirl'
  | 'directional-push-up'
  | 'film-burn'
  | 'sun-flare'
  | 'flash-shutter'
  | 'luma-fade'
  | 'crossfade'
  | 'dip-black'
  | 'dip-white'
  | 'diagonal-slash'
  | 'split-doors'
  | 'iris-circle'
  | 'wipe-left'
  | 'slide-left'
  | 'slide-right'
  | 'zoom-dissolve';

export type ColorLook =
  | 'original'
  | 'clean-daylight'
  | 'golden-hour'
  | 'alpine-crisp'
  | 'subtle-film';

export type WindNoiseLevel = 'off' | 'light' | 'strong';

export type MapLayerId =
  | 'satellite'
  | 'street'
  | 'cyclosm'
  | 'topo'
  | 'editorial-light'
  | 'dark-heat'
  | 'terrain-hillshade'
  | 'natgeo-atlas'
  | 'carto-voyager'
  | 'carto-positron'
  | 'opentopo-contours'
  | 'velong-club-edition';

export type MapShape = 'square' | 'round';
export type MapCameraMode = 'overview' | 'follow';
export type RouteColorMode = 'solid' | 'speed' | 'grade' | 'power';
export type PipCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface TelemetrySample {
  timeSec: number;
  lat: number;
  lon: number;
  speedKph: number;
  elevationM: number;
  gradePct: number;
  powerW: number;
  heartRateBpm: number;
  cadenceRpm: number;
  distanceKm: number;
  vam: number;
  lapIndex: number;
  variaCars: number;
  variaApproachKph: number;
  variaDistanceM: number; // 0 means no approaching vehicle
  frontGearTeeth?: number; // e.g. 52 or 36 (Di2 / SRAM AXS)
  rearGearTeeth?: number; // e.g. 11..34
  gearIndex?: number; // 1..12 cassette position (1 = easiest/largest cog, 12 = hardest/11T)
  leftRightBalancePct?: number; // Left leg % (e.g. 49 -> 49% L | 51% R)
  temperatureC?: number; // Ambient °C from head unit
}

export interface LapSplit {
  index: number;
  label: string;
  startTimeSec: number;
  endTimeSec: number;
  distanceKm: number;
  avgPowerW: number;
  avgSpeedKph: number;
}

export interface HighlightMarker {
  id: string;
  type: 'top-speed' | 'peak-power-5s' | 'peak-power-15s' | 'steepest-grade' | 'max-hr';
  label: string;
  valueText: string;
  rideTimeSec: number;
  color: string;
}

export interface RideSummary {
  totalDistanceKm: number;
  totalElevationGainM: number;
  avgSpeedKph: number;
  maxSpeedKph: number;
  avgPowerW: number;
  maxPowerW: number;
  avgHrBpm: number;
  maxHrBpm: number;
  durationSec: number;
  startLocationLabel: string;
}

export interface RideTelemetry {
  name: string;
  sourceFormat: 'FIT' | 'GPX' | 'TCX' | 'GPMF' | 'DEMO';
  startEpochMs?: number; // True UTC ride start timestamp for 1-click clock auto-sync
  samples: TelemetrySample[];
  laps: LapSplit[];
  highlights: HighlightMarker[];
  summary: RideSummary;
  bounds: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
    minEle: number;
    maxEle: number;
  };
}

export type ClipCreationSource = 'gpmf-gpsu' | 'quicktime-iso' | 'mvhd' | 'file-mtime';
export type ClipSyncSource = 'gps' | 'clock' | 'anchor' | 'manual' | 'spread' | 'peak';
export type SyncTimestampMode = 'auto' | 'start' | 'end';

export interface ClipGpsPoint {
  offsetSec: number;
  lat: number;
  lon: number;
  speedKph?: number;
}

export interface VideoClip {
  id: string;
  name: string;
  sourceType: 'demo' | 'file';
  demoScene?: 'alpine-climb' | 'peloton-sprint' | 'switchback-descent';
  demoImageUrl?: string;
  videoUrl?: string;
  creationEpochMs?: number; // Video clock timestamp for 1-click auto-sync
  creationSource?: ClipCreationSource;
  gpsLat?: number; // Embedded camera GPS latitude (e.g., iPhone QuickTime ISO6709 or GoPro GPMF)
  gpsLon?: number; // Embedded camera GPS longitude
  gpsTrack?: ClipGpsPoint[]; // Optional sampled GPS trajectory (GoPro GPMF) for heading & out-and-back disambiguation
  sourceDurationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  /** Optional explicit starting ride second inside the shared FIT/GPX file for multi-clip mixes */
  rideStartSec?: number;
  syncSource?: ClipSyncSource;
  syncDetail?: string; // Human-readable diagnostic of how this clip locked to .FIT
  gpsErrorM?: number; // Closest spatial match error in meters (when GPS-locked)
  /** Optional explicit ride-phase timeline start (sec from 0) allowing black-space gaps on V1 */
  timelineStartSec?: number;
  speedMultiplier: number; // 0.5x to 8x
  colorLook: ColorLook;
  stabilize: boolean;
  transitionOut: TransitionType;
  transitionDurationSec: number; // 0.2 to 2.5
  transitionEasing?: TransitionEasing;
  transitionIntensity?: number; // 0.3 to 1.5
  transitionAlignment?: TransitionAlignment;
  volume: number; // 0 to 1
}

export interface RearCamPipConfig {
  enabled: boolean;
  sourceType: 'demo' | 'file';
  name: string;
  demoImageUrl?: string;
  videoUrl?: string;
  syncOffsetMs: number;
  corner: PipCorner;
  sizePct: number; // 18..38 (% of stage width)
  mirrorHorizontal: boolean;
}

export interface SegmentZone {
  id: string;
  name: string;
  kind: 'climb' | 'sprint';
  startTimeSec: number; // Timeline seconds
  endTimeSec: number;
  targetPrSec?: number;
}

export interface HudFadeRange {
  id: string;
  label: string;
  startTimeSec: number;
  endTimeSec: number;
  fadeSec: number; // 0.2..2.0
}

export interface TrackerKeyframe {
  timeSec: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type TrackerEasingMode = 'cubic-bezier' | 'ease-in-out' | 'catmull-rom' | 'linear';

export interface RiderTracker {
  id: string;
  riderName: string;
  subLabel: string;
  showLiveMetrics: boolean;
  startTimeSec: number;
  endTimeSec: number;
  color: string;
  pointerLength: number; // px relative to 1080p
  dotStyle: 'ring' | 'solid' | 'crosshair';
  pillOpacity: number; // 0.2 to 1.0
  smoothing: number; // 0 to 1
  easing?: TrackerEasingMode;
  bezierHandles?: [number, number, number, number]; // [x1, y1, x2, y2]
  autoTrack?: boolean; // Automatically track rider from 1 keyframe
  autoTracked?: boolean; // Whether optical tracking waypoints were generated
  anchorKeyframe?: TrackerKeyframe; // Original single user pin for re-tracking
  keyframes: TrackerKeyframe[];
}

export interface TextOverlay {
  id: string;
  text: string;
  subText?: string;
  startTimeSec: number;
  endTimeSec: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  fontFamily: 'Plus Jakarta Sans' | 'Barlow Condensed' | 'Playfair Display' | 'JetBrains Mono';
  fontWeight: 500 | 600 | 700;
  fontSize: number; // px at 1080p
  color: string;
  backdrop: 'none' | 'shadow' | 'frosted' | 'solid';
  align: 'left' | 'center' | 'right';
  fadeInSec: number;
  fadeOutSec: number;
}

export interface GraphicOverlayItem {
  id: string;
  name: string;
  imageUrl: string;
  startTimeSec: number;
  endTimeSec: number;
  x: number; // normalized 0..1 (center)
  y: number; // normalized 0..1 (center)
  widthPct: number; // 6..100 (% of stage width)
  opacity: number; // 0.1..1
  borderRadius: number; // px at 720p
  lane: number; // 0, 1, 2... for visual stacking
}

export interface OverlayVideoClip {
  id: string;
  name: string;
  videoUrl: string;
  startTimeSec: number; // Timeline ride-phase seconds
  endTimeSec: number;
  sourceDurationSec: number;
  trimStartSec: number;
  x: number; // normalized 0..1 (center)
  y: number; // normalized 0..1 (center)
  widthPct: number; // 15..100 (% of stage width)
  opacity: number; // 0.1..1
  volume: number; // 0..1
  muted: boolean;
  mirrorHorizontal: boolean;
  borderRadius: number; // px at 720p
  lane: number; // 0, 1, 2... for stacking multiple videos on top of each other
}

export interface ExtraAudioClip {
  id: string;
  name: string;
  audioUrl: string;
  startTimeSec: number; // Full timeline seconds (from 0)
  endTimeSec: number;
  sourceDurationSec: number;
  trimStartSec?: number; // Source offset when start is clipped
  fadeInSec?: number;
  fadeOutSec?: number;
  volume: number; // 0..1
  muted: boolean;
  lane: number; // 0, 1, 2... for stacking multiple audio files
}

export interface AudioConfig {
  a1Muted: boolean;
  a1Solo: boolean;
  a1Locked: boolean;
  a1Volume: number;
  windNoiseReducer: WindNoiseLevel;
  a2Muted: boolean;
  a2Solo: boolean;
  a2Locked: boolean;
  a2Volume: number;
  primaryMusicMuted?: boolean; // Independently mute just the primary A2 clip without silencing extra audio tracks
  musicFadeInSec?: number;
  musicFadeOutSec?: number;
  musicStartSec?: number; // Full-timeline start for clipping Main Music (A2)
  musicEndSec?: number; // Full-timeline end for clipping Main Music (A2)
  musicTrimStartSec?: number; // Source offset when A2 start is clipped
  musicName: string | null;
  musicUrl: string | null;
}

export interface TrackMeta {
  v3Visible: boolean;
  v3Locked: boolean;
  v2Visible: boolean;
  v2Locked: boolean;
  v1Visible: boolean;
  v1Locked: boolean;
  t1Visible: boolean;
}

export interface WidgetOffsets {
  speed: { dx: number; dy: number; scale: number; visible: boolean };
  power: { dx: number; dy: number; scale: number; visible: boolean };
  hr: { dx: number; dy: number; scale: number; visible: boolean };
  cadence: { dx: number; dy: number; scale: number; visible: boolean };
  elevation: { dx: number; dy: number; scale: number; visible: boolean };
  map: { dx: number; dy: number; scale: number; visible: boolean };
  lap: { dx: number; dy: number; scale: number; visible: boolean };
  ghost?: { dx: number; dy: number; scale: number; visible: boolean };
  segment?: { dx: number; dy: number; scale: number; visible: boolean };
  proStrip?: { dx: number; dy: number; scale: number; visible: boolean };
  location?: { dx: number; dy: number; scale: number; visible: boolean };
  leaderboard?: { dx: number; dy: number; scale: number; visible: boolean };
  sponsor?: { dx: number; dy: number; scale: number; visible: boolean };
  poweredBy?: { dx: number; dy: number; scale: number; visible: boolean };
}

export type WidgetKey = keyof WidgetOffsets;

export interface CustomHudStyleDefinition {
  id: string; // e.g. "custom-173..."
  numericId: number; // >= 100
  name: string;
  author?: string;
  description: string;
  baseLayout:
    | 'broadcast-bar'
    | 'editorial-floating'
    | 'circular-dial'
    | 'karoo-sparklines'
    | 'kinetic-sprint'
    | 'climb-rail'
    | 'glass-pills'
    | 'social-story';
  surfaceTheme: 'dark-matte' | 'frosted-dark' | 'frosted-light' | 'transparent' | 'gradient-warm';
  accentColor: string;
  secondaryColor: string;
  fontFamily: 'Barlow Condensed' | 'Plus Jakarta Sans' | 'Playfair Display' | 'JetBrains Mono';
  mapShape: MapShape;
  mapOpacity: number;
  letterbox?: boolean;
  showSparklines?: boolean;
  showZoneBar?: boolean;
  createdAt: string;
}

export interface LocationWaypoint {
  id: string;
  timeSec: number;
  areaName: string;
  subArea?: string;
}

export interface MostValuableRiderConfig {
  enabled: boolean;
  clubLabel?: string;
  awardTitle: string;
  riderName: string;
  subtitle: string;
  photoDataUrl: string | null;
  stat1Label: string;
  stat1Value: string;
  stat2Label: string;
  stat2Value: string;
  stat3Label: string;
  stat3Value: string;
  durationSec: number;
  /** Optional explicit full-timeline start sec (allows dragging & black-space gaps) */
  timelineStartSec?: number;
  theme: 'velong' | 'gold' | 'ft-sponsor';
  showSponsorPlate?: boolean;
  footerText?: string;
}

export interface OutroCardConfig {
  enabled: boolean;
  durationSec: number; // 2..10s
  /** Optional explicit full-timeline start sec (allows dragging & black-space gaps) */
  timelineStartSec?: number;
  kickerLabel: string;
  title: string;
  subtitle: string;
  theme: 'velong' | 'dark' | 'ft-sponsor' | 'gold';
  showRouteMap: boolean;
  showPoweredByBadge: boolean;
  footerText: string;
  stat1Label: string;
  stat1Value: string; // blank = auto-animated from ride telemetry
  stat2Label: string;
  stat2Value: string;
  stat3Label: string;
  stat3Value: string;
  stat4Label: string;
  stat4Value: string;
}

export interface MediaBinItem {
  id: string;
  name: string;
  sourceType: 'demo' | 'file';
  demoScene?: 'alpine-climb' | 'peloton-sprint' | 'switchback-descent';
  demoImageUrl?: string;
  videoUrl?: string;
  creationEpochMs?: number;
  creationSource?: ClipCreationSource;
  gpsLat?: number;
  gpsLon?: number;
  gpsTrack?: ClipGpsPoint[];
  durationSec: number;
  inSec: number;
  outSec: number;
  transcoding?: boolean;
  fileSizeBytes?: number;
}

export interface IntroSlateConfig {
  enabled: boolean;
  durationSec: number; // 2..15s
  rideTitle: string;
  dateLabel: string;
  routeLabel: string;
  weatherLabel: string;
  roster: string[]; // Starting peloton roll-call
  showFtSponsor: boolean;
  style?: 'velong-hype' | 'peloton-classic';
  soundMode?: 'freewheel-drop' | 'freewheel-pure' | 'off';
  theme?: 'velong' | 'midnight' | 'gold' | 'crimson' | 'emerald';
  brandName?: string;
  hypeTagline?: string;
  rosterTitle?: string;
  leadRiderBadge?: string;
  footerText?: string;
  showRouteMap?: boolean;
  showRoster?: boolean;
  showVelongLogo?: boolean;
  backgroundImageUrl?: string | null;
}

export interface GroupRiderEntry {
  id: string;
  name: string;
  tag: string;
  color: string;
  weightKg: number;
  isPrimary?: boolean;
  /** Offset used for built-in peloton teammates before importing a 2nd .FIT */
  powerOffsetPct?: number;
  speedOffsetKph?: number;
  /** Optional real imported RideTelemetry for true multi-rider .FIT/.GPX race battle */
  telemetry?: RideTelemetry;
}

export interface SponsorPopup {
  id: string;
  timeSec: number;
  durationSec: number; // default 4s
  sponsorName: string;
  headline: string;
  subline: string;
  accentColor: string;
  showFtLogo: boolean;
}

export interface BeatSyncConfig {
  bpm: number;
  beatTimesSec: number[];
  dropTimesSec: number[];
  source: 'audio' | 'bpm';
}

export interface HudConfig {
  styleId: number; // 1..75 for built-in, >= 100 for custom imported/created styles
  customStyleId?: string | null;
  accentColor: string;
  units: UnitSystem;
  smoothingSec: 1 | 3 | 5;
  hudOpacity: number; // 0.3..1
  hudScale: number; // 0.7..1.4
  widgets: WidgetOffsets;
  mapLayer: MapLayerId;
  mapShape: MapShape;
  mapOpacity: number; // 0.0..1.0
  mapZoom: number; // 12..16
  mapCameraMode: MapCameraMode;
  routeColorMode: RouteColorMode;
  privacyZoneMeters: number; // 0..2000
  showGhostComparison: boolean;
  showVariaRadar?: boolean;
  showLapSplits: boolean;
  showOutroCard: boolean;
  showSafeZone: boolean;
  ftpWatts: number;
  riderWeightKg?: number; // default 70 kg for live W/kg
  cleanSensorGlitches?: boolean; // median spike & dropout filter
  showWkg?: boolean;
  showGearIndicator?: boolean; // Shimano Di2 / SRAM AXS cassette widget
  showPowerBalance?: boolean; // L/R power balance bar
  showTemperature?: boolean; // Ambient °C / °F readout
  showSegmentBanner?: boolean; // Strava-style Climb / Sprint segment chaser
  showLocationBadge?: boolean; // Current passing area / landmark display
  locationDisplayMode?: 'both' | 'map-footer' | 'widget';
  showLeaderboard?: boolean; // Group Ride Multi-Rider Leaderboard
  showSponsorPopups?: boolean; // Timed FT Cycle Care mid-roll lower-third popups
}

export interface DriftSyncPins {
  pin1TimelineSec: number | null;
  pin1RideSec: number | null;
  pin2TimelineSec: number | null;
  pin2RideSec: number | null;
}

export interface StudioProject {
  id: string;
  name: string;
  updatedAt: string;
  aspectRatio: AspectRatio;
  syncOffsetMs: number;
  driftPins?: DriftSyncPins;
  customLapMarkersSec?: number[];
  rearCam?: RearCamPipConfig;
  segments?: SegmentZone[];
  hudFadeRanges?: HudFadeRange[];
  locationWaypoints?: LocationWaypoint[];
  mvrCard?: MostValuableRiderConfig;
  outroCard?: OutroCardConfig;
  introSlate?: IntroSlateConfig;
  groupRiders?: GroupRiderEntry[];
  sponsorPopups?: SponsorPopup[];
  beatSync?: BeatSyncConfig;
  clips: VideoClip[];
  overlayVideoClips?: OverlayVideoClip[];
  riderTrackers: RiderTracker[];
  textOverlays: TextOverlay[];
  graphicOverlays?: GraphicOverlayItem[];
  extraAudioClips?: ExtraAudioClip[];
  audio: AudioConfig;
  trackMeta: TrackMeta;
  hud: HudConfig;
}

export interface ActiveSegmentEvaluation {
  segment: SegmentZone;
  progress01: number;
  remainingKm: number;
  avgGradePct: number;
  elapsedSec: number;
  prDeltaSec: number | null;
  completed?: boolean;
}

export interface EvaluatedTelemetry {
  sample: TelemetrySample;
  smoothedSpeedKph: number;
  smoothedPowerW: number;
  smoothedHrBpm: number;
  smoothedCadenceRpm: number;
  smoothedGradePct: number;
  wPerKg: number;
  frontGearTeeth: number;
  rearGearTeeth: number;
  gearIndex: number; // 1..12
  leftBalancePct: number; // e.g. 49 -> 49% L / 51% R
  temperatureC: number;
  rideTimeSec: number;
  ghostDeltaSec: number | null; // negative = ahead, positive = behind
  ghostSample: TelemetrySample | null;
  currentLap: LapSplit | null;
  lapElapsedSec: number;
  distanceToSummitKm: number;
  inPrivacyZone: boolean;
  recentPowerHistory: number[];
  recentSpeedHistory: number[];
  recentHrHistory: number[];
  recentCadenceHistory: number[];
  totalVariaPassingsSoFar: number;
  activeSegment: ActiveSegmentEvaluation | null;
  hudFadeAlpha: number; // 0..1 smooth HUD auto-hide multiplier
}

export interface HudStyleMeta {
  id: number;
  name: string;
  pack:
    | 'Broadcast & Race'
    | 'Editorial & Minimal'
    | 'Bike Computers'
    | 'Viral Creator'
    | 'Social Story Pro'
    | 'Pro Peloton & Studio'
    | 'Hyper Pro Telemetry'
    | 'Broadcast & Kinetic Lab'
    | 'Velong Community'
    | 'Wahoo & Garmin Units'
    | 'FT Cycle Care Sponsor';
  inspiration: string;
  description: string;
  defaultAccent: string;
  defaultMapShape: MapShape;
  defaultMapLayer?: MapLayerId;
  clubEdition?: boolean;
  sponsorEdition?: boolean;
  lightSurface?: boolean;
  letterbox?: boolean;
}
