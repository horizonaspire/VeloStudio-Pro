import {
  drawFtLogo,
  drawVelongLogo,
  VELONG_BLUE,
  VELONG_ORANGE,
} from './mapRenderer';
import type { HudExtraHelpers } from './hudExtras';
import type { EvaluatedTelemetry, HudConfig, RideTelemetry } from '../types/studio';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes live GPS compass heading (0..359 deg) and 8-point cardinal direction
 * from surrounding ride telemetry samples.
 */
function computeCompassHeading(
  ride: RideTelemetry,
  evaluated: EvaluatedTelemetry,
  animSec: number
): { headingDeg: number; cardinal: string } {
  const samples = ride.samples;
  const idx = clamp(
    Math.round(
      (evaluated.rideTimeSec / Math.max(1, ride.summary.durationSec)) *
        Math.max(0, samples.length - 1)
    ),
    0,
    Math.max(0, samples.length - 1)
  );
  let headingDeg = 204;

  if (samples.length >= 2) {
    const i0 = Math.max(0, idx - 3);
    const i1 = Math.min(samples.length - 1, idx + 3);
    const p0 = samples[i0];
    const p1 = samples[i1];
    if (p0 && p1 && (p0.lat !== p1.lat || p0.lon !== p1.lon)) {
      const lat1 = degToRad(p0.lat);
      const lat2 = degToRad(p1.lat);
      const dLon = degToRad(p1.lon - p0.lon);
      const y = Math.sin(dLon) * Math.cos(lat2);
      const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
      const brng = (Math.atan2(y, x) * 180) / Math.PI;
      headingDeg = ((brng % 360) + 360) % 360;
    } else {
      headingDeg = ((204 + Math.sin(animSec * 0.25) * 12) % 360 + 360) % 360;
    }
  }

  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(headingDeg / 45) % 8];
  return { headingDeg: Math.round(headingDeg) % 360, cardinal };
}

/**
 * Formats cycling pace as M:SS /KM or M:SS /MI matching the Garmin/VIRB radial dial style.
 */
function formatPace(speedKph: number, units: HudConfig['units']): string {
  const speed = units === 'imperial' ? speedKph * 0.621371 : speedKph;
  const unitLabel = units === 'imperial' ? '/MI' : '/KM';
  if (speed < 1.5) return `--:-- ${unitLabel}`;
  const totalSec = Math.min(59 * 60 + 59, Math.round(3600 / speed));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')} ${unitLabel}`;
}

/**
 * 2-bone analytical inverse kinematics (hip -> knee -> pedal)
 * Bending knee forward (+x) for a realistic right-facing road cyclist.
 */
function solveKnee2Bone(
  hx: number,
  hy: number,
  fx: number,
  fy: number,
  thighLen: number,
  shinLen: number
): { kx: number; ky: number } {
  const dx = fx - hx;
  const dy = fy - hy;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(thighLen - shinLen) + 0.001;
  const maxDist = thighLen + shinLen - 0.001;
  const d = clamp(rawDist, minDist, maxDist);

  const cosA = clamp(
    (thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d),
    -1,
    1
  );
  const angleToFoot = Math.atan2(dy, dx);
  const bendAngle = Math.acos(cosA);

  // Subtract bendAngle in canvas coords (+y down) to push knee forward (+x)
  const kneeAngle = angleToFoot - bendAngle;
  return {
    kx: hx + Math.cos(kneeAngle) * thighLen,
    ky: hy + Math.sin(kneeAngle) * thighLen,
  };
}

interface AnimatedCyclistOpts {
  speedKph: number;
  cadenceRpm: number;
  gradePct: number;
  animSec: number;
  bodyColor: string;
  farLegColor: string;
  frameColor: string;
  wheelRimColor: string;
  spokeColor: string;
  accentSpokeColor: string;
  roadColor: string;
  roadDashColor: string;
  aeroStreaks?: boolean;
  crankGlowColor?: string;
  steepTiltBoost?: boolean;
  aeroTuck?: boolean;
}

/**
 * Renders a crisp, 4K-scalable animated drop-bar road cyclist with:
 * - Live wheel rotation (spokes + rotating rim accent)
 * - 2-bone IK articulated pedaling legs (near + far leg) synced to cadence RPM
 * - Grade-reactive bike tilt + subtle cadence torso motion & climb standing posture
 * - Speed-scrolling asphalt road line beneath the wheels
 */
function drawAnimatedCyclist(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number, // unit scale (~ radius * 0.0115)
  opts: AnimatedCyclistOpts
) {
  const effectiveSpeed = Math.max(8, opts.speedKph);
  const effectiveCadence = clamp(opts.cadenceRpm > 10 ? opts.cadenceRpm : 84, 52, 130);

  // Wheel & crank kinematics
  const wheelAngle = opts.animSec * (effectiveSpeed * 0.34);
  const crankAngle = opts.animSec * (effectiveCadence / 60) * Math.PI * 2;
  const pedalBounce = Math.sin(crankAngle * 2);

  // Gentle road pitch (applied to BOTH road surface and bike so front & rear wheels stay 100% grounded & balanced)
  const tiltFactor = opts.steepTiltBoost ? 0.015 : 0.008;
  const pitchRad = clamp(-opts.gradePct * tiltFactor, -0.14, 0.11);

  // Standing-climb lift on steep gradients
  const isStandingClimb = opts.steepTiltBoost && opts.gradePct >= 5.5;
  const standLift = isStandingClimb ? 4.0 : 0;

  ctx.save();
  ctx.translate(cx, cy);

  // Exact wheel + tire geometry so BOTH front & rear tires rest flush on the road line
  const wheelR = 13.4 * s;
  const tireStroke = Math.max(2.2, 3.0 * s);
  const roadY = 23.5 * s;
  const roadHalfW = 54 * s;
  const wheelY = roadY - wheelR - tireStroke * 0.52;

  // Apply road grade pitch to the entire road + bike assembly so neither wheel ever floats off the road
  ctx.translate(0, roadY);
  ctx.rotate(pitchRad);
  ctx.translate(0, -roadY);

  // Grounded road line directly kissing both front & rear tires
  ctx.save();
  ctx.strokeStyle = opts.roadColor;
  ctx.lineWidth = Math.max(1.2, 1.35 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-roadHalfW, roadY);
  ctx.lineTo(roadHalfW, roadY);
  ctx.stroke();

  // Animated speed-scrolling asphalt ticks parallel to the road plane
  const dashSpacing = 14 * s;
  const scrollOffset = ((opts.animSec * effectiveSpeed * 2.2 * s) % dashSpacing + dashSpacing) % dashSpacing;
  ctx.strokeStyle = opts.roadDashColor;
  ctx.lineWidth = Math.max(1, 1.15 * s);
  for (let x = -roadHalfW + dashSpacing - scrollOffset; x < roadHalfW - 4 * s; x += dashSpacing) {
    const len = 5.2 * s;
    const edgeFade = 1 - Math.abs(x) / roadHalfW;
    ctx.globalAlpha = clamp(edgeFade * 0.85, 0.1, 0.85);
    ctx.beginPath();
    ctx.moveTo(x, roadY + 3.2 * s);
    ctx.lineTo(x + len, roadY + 3.2 * s);
    ctx.stroke();
  }
  ctx.restore();

  // Optional dynamic aero speed streaks behind the rider (aligned with road plane)
  if (opts.aeroStreaks) {
    ctx.save();
    const streakCount = 4;
    for (let i = 0; i < streakCount; i++) {
      const phase = ((opts.animSec * (effectiveSpeed * 0.11) + i * 0.27) % 1);
      const sy = (-18 + i * 9.5) * s;
      const sxEnd = (-24 - phase * 20) * s;
      const sLen = (11 + (1 - phase) * 14) * s;
      ctx.globalAlpha = (1 - phase) * 0.55;
      ctx.strokeStyle = i % 2 === 0 ? opts.accentSpokeColor : opts.bodyColor;
      ctx.lineWidth = Math.max(1, 1.35 * s);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sxEnd - sLen, sy);
      ctx.lineTo(sxEnd, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bike geometry coordinates (symmetrical wheelbase, both axles level at wheelY)
  const rearX = -22.5 * s;
  const frontX = 22.5 * s;

  const bbX = -2.2 * s;
  const bbY = wheelY + 1.8 * s;
  const seatClusterX = -11.5 * s;
  const seatClusterY = wheelY - 17.5 * s;
  const saddleX = -14.0 * s;
  const saddleY = wheelY - 22.5 * s;
  const headTopX = 14.5 * s;
  const headTopY = wheelY - 19.5 * s;
  const headBotX = 16.5 * s;
  const headBotY = wheelY - 13.2 * s;
  const barX = 21.8 * s;
  const barY = wheelY - 21.2 * s;

  // Optional glowing cadence halo around bottom bracket
  if (opts.crankGlowColor) {
    ctx.save();
    const glowR = (10.5 + 1.8 * Math.sin(crankAngle)) * s;
    const grad = ctx.createRadialGradient(bbX, bbY, 1 * s, bbX, bbY, glowR);
    grad.addColorStop(0, opts.crankGlowColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bbX, bbY, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Draw spinning wheels helper
  const drawWheel = (wx: number, wy: number, phaseOffset: number) => {
    ctx.save();
    ctx.translate(wx, wy);

    // Subtle dark wheel disc backdrop for depth
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.fill();

    // Rotating spokes (6 crisp radial spokes)
    const spokeCount = 6;
    for (let i = 0; i < spokeCount; i++) {
      const a = wheelAngle + phaseOffset + (i * Math.PI * 2) / spokeCount;
      ctx.strokeStyle = i === 0 ? opts.accentSpokeColor : opts.spokeColor;
      ctx.lineWidth = Math.max(0.9, (i === 0 ? 1.55 : 1.05) * s);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (wheelR - 1.5 * s), Math.sin(a) * (wheelR - 1.5 * s));
      ctx.stroke();
    }

    // Outer tire / rim (exact tireStroke used for road contact alignment)
    ctx.strokeStyle = opts.wheelRimColor;
    ctx.lineWidth = tireStroke;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating aero rim highlight arc (makes spin ultra-obvious at a glance!)
    ctx.strokeStyle = opts.accentSpokeColor;
    ctx.lineWidth = Math.max(1.8, 2.5 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, wheelAngle + phaseOffset, wheelAngle + phaseOffset + 0.85);
    ctx.stroke();

    // Hub center
    ctx.fillStyle = opts.wheelRimColor;
    ctx.beginPath();
    ctx.arc(0, 0, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  drawWheel(rearX, wheelY, 0);
  drawWheel(frontX, wheelY, 0.7);

  // Far leg (drawn behind the frame for realistic 3D depth)
  const crankR = 7.4 * s;
  const hipX = saddleX + (isStandingClimb ? 4.5 : 1.2) * s + Math.cos(crankAngle) * 0.6 * s;
  const hipY = saddleY - (2.6 + standLift) * s + pedalBounce * 0.85 * s;

  const farAngle = crankAngle + Math.PI;
  const farFootX = bbX + Math.cos(farAngle) * crankR;
  const farFootY = bbY + Math.sin(farAngle) * crankR;
  const thighLen = 15.8 * s;
  const shinLen = 15.2 * s;
  const farKnee = solveKnee2Bone(hipX, hipY, farFootX, farFootY, thighLen, shinLen);

  // Far crank arm
  ctx.strokeStyle = opts.farLegColor;
  ctx.lineWidth = Math.max(1.4, 2.0 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bbX, bbY);
  ctx.lineTo(farFootX, farFootY);
  ctx.stroke();

  // Far leg thigh & shin
  ctx.strokeStyle = opts.farLegColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3.2, 5.2 * s);
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(farKnee.kx, farKnee.ky);
  ctx.stroke();

  ctx.lineWidth = Math.max(2.4, 3.8 * s);
  ctx.beginPath();
  ctx.moveTo(farKnee.kx, farKnee.ky);
  ctx.lineTo(farFootX, farFootY);
  ctx.stroke();

  // Far shoe
  ctx.lineWidth = Math.max(2.0, 2.9 * s);
  ctx.beginPath();
  ctx.moveTo(farFootX - 1.5 * s, farFootY);
  ctx.lineTo(farFootX + 4.0 * s, farFootY + 0.8 * s);
  ctx.stroke();

  // Crisp Diamond Road-Bike Frame
  ctx.save();
  ctx.strokeStyle = opts.frameColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Chainstay & seatstay
  ctx.lineWidth = Math.max(1.6, 2.25 * s);
  ctx.beginPath();
  ctx.moveTo(rearX, wheelY);
  ctx.lineTo(bbX, bbY);
  ctx.moveTo(rearX, wheelY);
  ctx.lineTo(seatClusterX, seatClusterY);
  ctx.stroke();

  // Main triangle (seat tube, down tube, top tube) + fork
  ctx.lineWidth = Math.max(2.0, 2.75 * s);
  ctx.beginPath();
  ctx.moveTo(bbX, bbY);
  ctx.lineTo(saddleX + 1.0 * s, saddleY + 1.0 * s);
  ctx.moveTo(bbX, bbY);
  ctx.lineTo(headBotX, headBotY);
  ctx.moveTo(seatClusterX, seatClusterY);
  ctx.lineTo(headTopX, headTopY);
  ctx.moveTo(headTopX, headTopY);
  ctx.lineTo(headBotX, headBotY);
  ctx.lineTo(frontX, wheelY);
  ctx.stroke();

  // Saddle
  ctx.lineWidth = Math.max(2.2, 3.0 * s);
  ctx.beginPath();
  ctx.moveTo(saddleX - 4.8 * s, saddleY);
  ctx.lineTo(saddleX + 4.2 * s, saddleY + 0.5 * s);
  ctx.stroke();

  // Stem & Drop Handlebars
  ctx.lineWidth = Math.max(1.8, 2.4 * s);
  ctx.beginPath();
  ctx.moveTo(headTopX, headTopY);
  ctx.lineTo(barX, barY);
  ctx.arc(barX + 0.4 * s, barY + 3.4 * s, 3.4 * s, -Math.PI / 2, Math.PI * 0.65);
  ctx.stroke();

  // Chainring circle
  ctx.fillStyle = opts.frameColor;
  ctx.beginPath();
  ctx.arc(bbX, bbY, 3.8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cyclist Torso, Head/Aero Helmet & Arms
  const tuckDrop = opts.aeroTuck ? 3.5 : 0;
  const shoulderX = 10.5 * s + (isStandingClimb ? 3.2 : 0) * s;
  const shoulderY =
    wheelY - (34.2 + standLift - tuckDrop) * s + pedalBounce * 1.15 * s;

  const elbowX = 14.2 * s + (isStandingClimb ? 2.0 : 0) * s;
  const elbowY = shoulderY + (opts.aeroTuck ? 7.8 : 9.2) * s;
  const handX = barX + 1.8 * s;
  const handY = barY + (opts.aeroTuck ? 4.0 : 0.4) * s;

  ctx.save();
  ctx.strokeStyle = opts.bodyColor;
  ctx.fillStyle = opts.bodyColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Curved athletic cyclist back / torso silhouette
  ctx.beginPath();
  ctx.moveTo(hipX - 2.6 * s, hipY + 1.2 * s);
  ctx.quadraticCurveTo(
    (hipX + shoulderX) * 0.5 - 3.0 * s,
    Math.min(hipY, shoulderY) - 6.8 * s,
    shoulderX + 2.4 * s,
    shoulderY - 1.2 * s
  );
  ctx.lineTo(shoulderX - 0.5 * s, shoulderY + 5.2 * s);
  ctx.quadraticCurveTo(
    (hipX + shoulderX) * 0.5,
    (hipY + shoulderY) * 0.5 + 1.6 * s,
    hipX + 3.0 * s,
    hipY + 3.8 * s
  );
  ctx.closePath();
  ctx.fill();

  // Arm (shoulder -> elbow -> drop bar hoods)
  ctx.lineWidth = Math.max(2.6, 3.9 * s);
  ctx.beginPath();
  ctx.moveTo(shoulderX + 0.4 * s, shoulderY + 1.6 * s);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  // Head + Aero Helmet silhouette
  const headX = shoulderX + 8.0 * s;
  const headY = shoulderY - 1.4 * s + pedalBounce * 0.5 * s;
  ctx.beginPath();
  ctx.ellipse(headX, headY, 5.4 * s, 4.4 * s, 0.22, 0, Math.PI * 2);
  ctx.fill();
  // Aero helmet tail
  ctx.beginPath();
  ctx.moveTo(headX - 3.6 * s, headY - 3.5 * s);
  ctx.lineTo(headX - 8.2 * s, headY - 2.8 * s);
  ctx.lineTo(headX - 3.2 * s, headY + 0.6 * s);
  ctx.closePath();
  ctx.fill();

  // Near leg (foreground articulated pedaling leg)
  const nearFootX = bbX + Math.cos(crankAngle) * crankR;
  const nearFootY = bbY + Math.sin(crankAngle) * crankR;
  const nearKnee = solveKnee2Bone(hipX, hipY, nearFootX, nearFootY, thighLen, shinLen);

  // Near crank arm
  ctx.strokeStyle = opts.frameColor;
  ctx.lineWidth = Math.max(1.6, 2.3 * s);
  ctx.beginPath();
  ctx.moveTo(bbX, bbY);
  ctx.lineTo(nearFootX, nearFootY);
  ctx.stroke();

  // Near thigh
  ctx.strokeStyle = opts.bodyColor;
  ctx.lineWidth = Math.max(3.6, 5.8 * s);
  ctx.beginPath();
  ctx.moveTo(hipX + 0.8 * s, hipY + 0.8 * s);
  ctx.lineTo(nearKnee.kx, nearKnee.ky);
  ctx.stroke();

  // Near shin
  ctx.lineWidth = Math.max(2.6, 4.1 * s);
  ctx.beginPath();
  ctx.moveTo(nearKnee.kx, nearKnee.ky);
  ctx.lineTo(nearFootX, nearFootY);
  ctx.stroke();

  // Near cycling shoe
  ctx.lineWidth = Math.max(2.2, 3.2 * s);
  ctx.beginPath();
  ctx.moveTo(nearFootX - 1.6 * s, nearFootY);
  ctx.lineTo(nearFootX + 4.4 * s, nearFootY + 0.8 * s);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

/**
 * Draws the curved top GPS compass band (degree readout + rotating ticks + cardinal pill).
 */
function drawTopCompassArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  headingDeg: number,
  cardinal: string,
  u: number,
  opts: {
    degreeColor: string;
    tickColor: string;
    pillBg: string;
    pillText: string;
    pillBorder?: string;
    showPointer?: boolean;
    pointerColor?: string;
  }
) {
  ctx.save();

  // Live heading degree at top outer rim (e.g. "204°")
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = opts.degreeColor;
  ctx.font = `700 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(`${headingDeg}°`, cx, cy - R * 0.905);

  // Subtle tick scale along curved top arc (-126 deg to -54 deg)
  const tickR = R * 0.805;
  const degSpan = 64; // degrees of compass visible across top arc
  const arcHalfRad = degToRad(34);
  const startCompass = Math.floor((headingDeg - degSpan / 2) / 5) * 5;
  const endCompass = Math.ceil((headingDeg + degSpan / 2) / 5) * 5;

  ctx.strokeStyle = opts.tickColor;
  for (let d = startCompass; d <= endCompass; d += 5) {
    const delta = d - headingDeg;
    const norm = delta / (degSpan / 2); // -1..1
    if (Math.abs(norm) > 1) continue;
    // Skip right behind the center cardinal pill
    if (Math.abs(norm) < 0.22) continue;

    const a = -Math.PI / 2 + norm * arcHalfRad;
    const isMajor = ((d % 15) + 15) % 15 === 0;
    const inner = tickR - (isMajor ? 4.2 : 2.3) * u;
    const outer = tickR + (isMajor ? 2.6 : 1.5) * u;
    ctx.lineWidth = (isMajor ? 1.4 : 0.95) * u;
    ctx.globalAlpha = (1 - Math.abs(norm) * 0.72) * (isMajor ? 0.85 : 0.55);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Center rounded cardinal badge ("W", "NW", etc.)
  const pillW = (cardinal.length > 1 ? 26 : 20) * u;
  const pillH = 14.5 * u;
  const pillY = cy - R * 0.79;

  ctx.fillStyle = opts.pillBg;
  ctx.beginPath();
  ctx.roundRect(cx - pillW / 2, pillY - pillH / 2, pillW, pillH, pillH / 2);
  ctx.fill();
  if (opts.pillBorder) {
    ctx.strokeStyle = opts.pillBorder;
    ctx.lineWidth = 1 * u;
    ctx.stroke();
  }

  ctx.fillStyle = opts.pillText;
  ctx.font = `800 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(cardinal, cx, pillY + 0.5 * u);

  if (opts.showPointer) {
    ctx.fillStyle = opts.pointerColor || VELONG_ORANGE;
    ctx.beginPath();
    ctx.moveTo(cx, cy - R * 0.705);
    ctx.lineTo(cx - 3.5 * u, cy - R * 0.745);
    ctx.lineTo(cx + 3.5 * u, cy - R * 0.745);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws a crisp rotated diamond icon anchor badge (speedometer, mountain, lightning, heart).
 */
function drawArcIconBadge(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  size: number,
  bgColor: string,
  iconColor: string,
  icon: 'speed' | 'mountain' | 'bolt' | 'heart' | 'grade',
  rotateRad = 0
) {
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(rotateRad);

  // Diamond badge
  const half = size * 0.52;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(-half, -half, half * 2, half * 2, size * 0.14);
  ctx.fill();

  // Unrotate icon so it stays upright & crisp
  ctx.rotate(-rotateRad);
  ctx.fillStyle = iconColor;
  ctx.strokeStyle = iconColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const r = size * 0.28;
  if (icon === 'speed') {
    ctx.lineWidth = Math.max(1.2, size * 0.11);
    ctx.beginPath();
    ctx.arc(0, r * 0.15, r, Math.PI * 0.85, Math.PI * 2.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, r * 0.2);
    ctx.lineTo(r * 0.72, -r * 0.42);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, r * 0.2, size * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'mountain') {
    ctx.beginPath();
    ctx.moveTo(-r * 1.15, r * 0.78);
    ctx.lineTo(-r * 0.28, -r * 0.72);
    ctx.lineTo(r * 0.22, r * 0.12);
    ctx.lineTo(r * 0.58, -r * 0.42);
    ctx.lineTo(r * 1.15, r * 0.78);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'bolt') {
    ctx.beginPath();
    ctx.moveTo(r * 0.25, -r * 1.05);
    ctx.lineTo(-r * 0.72, r * 0.1);
    ctx.lineTo(-r * 0.05, r * 0.1);
    ctx.lineTo(-r * 0.28, r * 1.08);
    ctx.lineTo(r * 0.75, -r * 0.12);
    ctx.lineTo(r * 0.06, -r * 0.12);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, r * 0.9);
    ctx.bezierCurveTo(-r * 1.3, r * 0.1, -r * 1.25, -r * 1.0, 0, -r * 0.28);
    ctx.bezierCurveTo(r * 1.25, -r * 1.0, r * 1.3, r * 0.1, 0, r * 0.9);
    ctx.fill();
  } else {
    // grade triangle
    ctx.beginPath();
    ctx.moveTo(-r * 1.05, r * 0.75);
    ctx.lineTo(r * 1.05, -r * 0.75);
    ctx.lineTo(r * 1.05, r * 0.75);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws a thick curved sweeping arc gauge inside the outer ring.
 */
function drawSweepArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  arcR: number,
  lineWidth: number,
  startRad: number,
  endRad: number,
  pct: number,
  counterClockwise: boolean,
  trackColor: string,
  fillColor: string | CanvasGradient,
  glowColor?: string
) {
  const safePct = clamp(pct, 0.04, 1);

  // Background track
  ctx.save();
  ctx.strokeStyle = trackColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cx, cy, arcR, startRad, endRad, counterClockwise);
  ctx.stroke();

  // Active sweep fill
  const delta = counterClockwise
    ? -(((startRad - endRad) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2))
    : (((endRad - startRad) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2));
  const activeEnd = startRad + delta * safePct;

  if (glowColor) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = lineWidth * 0.65;
  }
  ctx.strokeStyle = fillColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cx, cy, arcR, startRad, activeEnd, counterClockwise);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a crisp Velong Community circular emblem medallion perched cleanly on the dial rim.
 */
function drawVelongRimMedallion(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  lightMode = false
) {
  ctx.save();
  const mr = 12.5 * u;
  ctx.fillStyle = lightMode ? 'rgba(255, 255, 255, 0.96)' : 'rgba(10, 14, 22, 0.94)';
  ctx.beginPath();
  ctx.arc(x, y, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = VELONG_ORANGE;
  ctx.lineWidth = 1.4 * u;
  ctx.stroke();
  drawVelongLogo(ctx, x - 9.5 * u, y - 6 * u, 19 * u, 12 * u);
  ctx.restore();
}

/**
 * Draws a sleek Velong Community club telemetry wing card beside the radial dial.
 */
function drawVelongWingPill(
  h: HudExtraHelpers,
  x: number,
  y: number,
  w: number,
  ht: number,
  lightMode: boolean,
  subtitle: string
) {
  const { ctx, u, evaluated, pZone } = h;
  ctx.save();
  ctx.fillStyle = lightMode ? 'rgba(248, 250, 252, 0.88)' : 'rgba(13, 17, 24, 0.80)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, ht, 12 * u);
  ctx.fill();

  ctx.strokeStyle = lightMode ? 'rgba(12, 116, 188, 0.42)' : 'rgba(229, 115, 27, 0.45)';
  ctx.lineWidth = 1.2 * u;
  ctx.stroke();

  // Velong left accent stripe
  const stripeGrad = ctx.createLinearGradient(x, y, x, y + ht);
  stripeGrad.addColorStop(0, VELONG_ORANGE);
  stripeGrad.addColorStop(1, VELONG_BLUE);
  ctx.fillStyle = stripeGrad;
  ctx.beginPath();
  ctx.roundRect(x, y + 6 * u, 3.2 * u, ht - 12 * u, 2 * u);
  ctx.fill();

  // Club header with real Velong logo
  drawVelongLogo(ctx, x + 10 * u, y + 6 * u, 24 * u, 16 * u);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = lightMode ? '#0F172A' : '#F8FAFC';
  ctx.font = `800 ${Math.round(8.8 * u)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('VELONG COMMUNITY', x + 38 * u, y + 11.5 * u);
  ctx.fillStyle = VELONG_ORANGE;
  ctx.font = `700 ${Math.round(7.4 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(subtitle, x + 38 * u, y + 21 * u);

  // Subtle horizontal divider
  ctx.strokeStyle = lightMode ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1 * u;
  ctx.beginPath();
  ctx.moveTo(x + 10 * u, y + 29 * u);
  ctx.lineTo(x + w - 10 * u, y + 29 * u);
  ctx.stroke();

  // 3 live telemetry columns (Power, HR, Cadence)
  const cols = [
    { label: 'POWER', val: `${Math.round(evaluated.smoothedPowerW)}`, unit: 'W', color: pZone.color },
    { label: 'HEART', val: `${Math.round(evaluated.smoothedHrBpm)}`, unit: 'BPM', color: '#F43F5E' },
    { label: 'CAD', val: `${Math.round(evaluated.smoothedCadenceRpm)}`, unit: 'RPM', color: lightMode ? VELONG_BLUE : '#38BDF8' },
  ];
  const colW = (w - 20 * u) / 3;
  cols.forEach((c, idx) => {
    const cx = x + 10 * u + idx * colW + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = lightMode ? '#64748B' : '#94A3B8';
    ctx.font = `700 ${Math.round(7.2 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(c.label, cx, y + 38.5 * u);

    ctx.fillStyle = c.color;
    ctx.font = `800 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(c.val, cx, y + 52.5 * u);

    ctx.fillStyle = lightMode ? '#475569' : '#94A3B8';
    ctx.font = `700 ${Math.round(6.6 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(c.unit, cx, y + 61.5 * u);
  });

  // "POWERED BY [FT Cycle Care]" footer strip inside Velong telemetry wing
  const footY = y + ht - 19 * u;
  ctx.strokeStyle = lightMode ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1 * u;
  ctx.beginPath();
  ctx.moveTo(x + 10 * u, footY - 1.5 * u);
  ctx.lineTo(x + w - 10 * u, footY - 1.5 * u);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = lightMode ? '#475569' : '#94A3B8';
  ctx.font = `800 ${Math.round(6.6 * u)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('POWERED BY', x + 12 * u, footY + 8 * u);

  const ftW = Math.round(78 * u);
  const ftH = Math.round(14.5 * u);
  const ftX = x + w - ftW - 10 * u;
  const ftY = footY + 0.8 * u;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(ftX, ftY, ftW, ftH, 4 * u);
  ctx.fill();
  drawFtLogo(ctx, ftX + 3 * u, ftY + 1 * u, ftW - 6 * u, ftH - 2 * u);

  ctx.restore();
}

/**
 * Renders the 5 Velong Community Animated-Cyclist Radial Dial HUD Styles (#76-#80).
 */
export function renderVelongRadialStyles(
  sid: number,
  h: HudExtraHelpers,
  animSec: number
): boolean {
  const {
    ctx,
    height,
    u,
    pad,
    bottomSafe,
    spd,
    dist,
    ele,
    pZone,
    gradeColor,
    ride,
    evaluated,
    hud,
    placeWidget,
    drawElevationProfile,
  } = h;

  const { headingDeg, cardinal } = computeCompassHeading(ride, evaluated, animSec);
  const paceStr = formatPace(evaluated.smoothedSpeedKph, hud.units);
  const speedPct = clamp(evaluated.smoothedSpeedKph / 62, 0.06, 1);
  const powerPct = clamp(evaluated.smoothedPowerW / Math.max(200, hud.ftpWatts * 1.45), 0.06, 1);
  const hrPct = clamp((evaluated.smoothedHrBpm - 60) / 135, 0.08, 1);
  const gradePctVal = evaluated.smoothedGradePct;
  const gradeNorm = clamp((gradePctVal + 4) / 16, 0.08, 1);
  const eleSpan = Math.max(50, ride.bounds.maxEle - ride.bounds.minEle);
  const elePct = clamp(
    (evaluated.sample.elevationM - ride.bounds.minEle) / eleSpan,
    0.1,
    1
  );

  // Integer or 1-decimal crisp speed display matching the bold dial aesthetic
  const speedWhole =
    hud.units === 'imperial'
      ? Math.round(evaluated.smoothedSpeedKph * 0.621371)
      : Math.round(evaluated.smoothedSpeedKph);
  const gradeSign = gradePctVal > 0.05 ? '+' : '';
  const gradeText = `GRADE ${gradeSign}${gradePctVal.toFixed(1)}%`;
  const eleText = `${ele.val} ${ele.unit}`;

  // =========================================================================
  // STYLE #76 — VELONG RADIAL DIAL CLASSIC (Faithful Screenshot Tribute)
  // =========================================================================
  if (sid === 76) {
    const dialSize = Math.round(252 * u);
    const R = dialSize / 2;
    const baseY = height - bottomSafe - dialSize;

    placeWidget('speed', pad, baseY, dialSize, dialSize, (rx, ry, rw, rh) => {
      const cx = rx + rw / 2;
      const cy = ry + rh / 2;

      ctx.save();
      // 1. Outer smoked translucent glass disc
      const outerGrad = ctx.createRadialGradient(cx, cy, R * 0.65, cx, cy, R);
      outerGrad.addColorStop(0, 'rgba(20, 24, 31, 0.60)');
      outerGrad.addColorStop(1, 'rgba(14, 18, 24, 0.50)');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.15 * u;
      ctx.stroke();

      // 2. Left Velong Cobalt Blue speed sweep arc (133° -> 222° clockwise)
      const arcR = R * 0.835;
      const arcThick = R * 0.155;
      const leftGrad = ctx.createLinearGradient(cx - R, cy + R * 0.5, cx - R * 0.6, cy - R * 0.6);
      leftGrad.addColorStop(0, VELONG_BLUE);
      leftGrad.addColorStop(1, '#22A8F0');
      drawSweepArc(
        ctx,
        cx,
        cy,
        arcR,
        arcThick,
        degToRad(133),
        degToRad(224),
        speedPct,
        false,
        'rgba(255, 255, 255, 0.08)',
        leftGrad,
        'rgba(12, 116, 188, 0.45)'
      );

      // 3. Right Velong Crimson/Orange elevation & grade arc (47° -> -44° counter-clockwise)
      const rightGrad = ctx.createLinearGradient(cx + R * 0.6, cy + R * 0.6, cx + R, cy - R * 0.5);
      rightGrad.addColorStop(0, '#BE123C');
      rightGrad.addColorStop(0.55, '#E11D48');
      rightGrad.addColorStop(1, VELONG_ORANGE);
      drawSweepArc(
        ctx,
        cx,
        cy,
        arcR,
        arcThick,
        degToRad(47),
        degToRad(-44),
        Math.max(0.18, Math.max(elePct, gradeNorm)),
        true,
        'rgba(255, 255, 255, 0.08)',
        rightGrad,
        'rgba(225, 29, 72, 0.4)'
      );

      // Bottom-left & bottom-right diamond icon badges
      const lBadgeA = degToRad(134);
      const rBadgeA = degToRad(46);
      drawArcIconBadge(
        ctx,
        cx + Math.cos(lBadgeA) * arcR,
        cy + Math.sin(lBadgeA) * arcR,
        21 * u,
        VELONG_BLUE,
        '#FFFFFF',
        'speed',
        degToRad(45)
      );
      drawArcIconBadge(
        ctx,
        cx + Math.cos(rBadgeA) * arcR,
        cy + Math.sin(rBadgeA) * arcR,
        21 * u,
        '#C81E4C',
        '#FFFFFF',
        'mountain',
        degToRad(45)
      );

      // 4. Top live compass arc (degree readout + ticks + cardinal pill)
      drawTopCompassArc(ctx, cx, cy, R, headingDeg, cardinal, u, {
        degreeColor: '#F8FAFC',
        tickColor: '#CBD5E1',
        pillBg: 'rgba(15, 20, 28, 0.85)',
        pillText: '#FFFFFF',
        pillBorder: 'rgba(255, 255, 255, 0.22)',
      });

      // 5. Inner translucent smoked core circle
      const innerR = R * 0.725;
      const innerGrad = ctx.createRadialGradient(cx, cy - innerR * 0.2, 6 * u, cx, cy, innerR);
      innerGrad.addColorStop(0, 'rgba(22, 26, 34, 0.78)');
      innerGrad.addColorStop(1, 'rgba(11, 14, 20, 0.84)');
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1 * u;
      ctx.stroke();

      // 6. Top Inner: Elevation + Grade (colored cleanly like screenshot)
      const slopeTint =
        gradePctVal >= 4
          ? '#FB7185'
          : gradePctVal <= -1.5
          ? '#F43F5E'
          : '#F87171';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = slopeTint;
      ctx.font = `800 ${Math.round(15.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(eleText, cx, cy - innerR * 0.66);

      ctx.fillStyle = slopeTint;
      ctx.font = `700 ${Math.round(9.8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(gradeText, cx, cy - innerR * 0.45);

      // 7. Centerpiece: Animated Drop-Bar Road Cyclist + Moving Road Line
      drawAnimatedCyclist(ctx, cx, cy - innerR * 0.02, R * 0.0112, {
        speedKph: evaluated.smoothedSpeedKph,
        cadenceRpm: evaluated.smoothedCadenceRpm,
        gradePct: gradePctVal,
        animSec,
        bodyColor: '#FFFFFF',
        farLegColor: 'rgba(226, 232, 240, 0.52)',
        frameColor: '#FFFFFF',
        wheelRimColor: '#FFFFFF',
        spokeColor: 'rgba(255, 255, 255, 0.55)',
        accentSpokeColor: VELONG_ORANGE,
        roadColor: 'rgba(255, 255, 255, 0.48)',
        roadDashColor: 'rgba(255, 255, 255, 0.55)',
      });

      // 8. Lower Inner: Bold Speed + Unit, Pace, Distance
      const speedY = cy + innerR * 0.56;
      const numStr = `${speedWhole}`;
      ctx.font = `800 ${Math.round(31 * u)}px "Oswald", "Plus Jakarta Sans", sans-serif`;
      const numW = ctx.measureText(numStr).width;
      ctx.font = `700 ${Math.round(13.5 * u)}px "Oswald", "Plus Jakarta Sans", sans-serif`;
      const unitW = ctx.measureText(spd.unit).width;
      const totalW = numW + 4 * u + unitW;
      const startX = cx - totalW / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(31 * u)}px "Oswald", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(numStr, startX, speedY);

      ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
      ctx.font = `700 ${Math.round(13.5 * u)}px "Oswald", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, startX + numW + 4 * u, speedY + 3.5 * u);

      // Pace (between speed and distance)
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.font = `700 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(paceStr, cx, cy + R * 0.625);

      // Distance at bottom outer rim
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(13.2 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${dist.val} ${dist.unit}`, cx, cy + R * 0.805);

      // Velong Community crest medallion perched at bottom rim
      drawVelongRimMedallion(ctx, cx, cy + R * 0.97, u, false);

      ctx.restore();
    });

    // Draggable companion Velong Community Power/HR/Cadence telemetry wing
    const wingW = Math.round(188 * u);
    const wingH = Math.round(90 * u);
    placeWidget('power', pad + dialSize + 12 * u, height - bottomSafe - wingH - 12 * u, wingW, wingH, (rx, ry, rw, rh) => {
      drawVelongWingPill(h, rx, ry, rw, rh, false, 'RADIAL CLASSIC');
    });

    return true;
  }

  // =========================================================================
  // STYLE #77 — VELONG TWIN-ORBIT POWER DIAL
  // =========================================================================
  if (sid === 77) {
    const dialSize = Math.round(260 * u);
    const R = dialSize / 2;
    const baseY = height - bottomSafe - dialSize;

    placeWidget('speed', pad, baseY, dialSize, dialSize, (rx, ry, rw, rh) => {
      const cx = rx + rw / 2;
      const cy = ry + rh / 2;

      ctx.save();
      // Deep obsidian-navy translucent disc
      const bgGrad = ctx.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
      bgGrad.addColorStop(0, 'rgba(13, 21, 36, 0.84)');
      bgGrad.addColorStop(0.76, 'rgba(10, 16, 28, 0.78)');
      bgGrad.addColorStop(1, 'rgba(8, 12, 22, 0.64)');
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(229, 115, 27, 0.45)';
      ctx.lineWidth = 1.4 * u;
      ctx.stroke();

      // Dual Orbit Sweeps: Outer Velong Orange Speed Arc + Inner Velong Blue Power Arc
      const outerArcR = R * 0.86;
      const innerArcR = R * 0.755;

      const orangeGrad = ctx.createLinearGradient(cx - R, cy + R * 0.4, cx - R * 0.4, cy - R * 0.7);
      orangeGrad.addColorStop(0, '#EA580C');
      orangeGrad.addColorStop(0.5, VELONG_ORANGE);
      orangeGrad.addColorStop(1, '#FBBF24');

      drawSweepArc(
        ctx,
        cx,
        cy,
        outerArcR,
        R * 0.095,
        degToRad(132),
        degToRad(226),
        speedPct,
        false,
        'rgba(229, 115, 27, 0.12)',
        orangeGrad,
        'rgba(229, 115, 27, 0.45)'
      );

      // Right Outer Arc: Power Zone FTP Sweep
      const pwrGrad = ctx.createLinearGradient(cx + R * 0.5, cy + R * 0.6, cx + R, cy - R * 0.6);
      pwrGrad.addColorStop(0, VELONG_BLUE);
      pwrGrad.addColorStop(0.65, '#38BDF8');
      pwrGrad.addColorStop(1, pZone.color);

      drawSweepArc(
        ctx,
        cx,
        cy,
        outerArcR,
        R * 0.095,
        degToRad(48),
        degToRad(-46),
        powerPct,
        true,
        'rgba(12, 116, 188, 0.14)',
        pwrGrad,
        'rgba(56, 189, 248, 0.4)'
      );

      // Inner subtle HR / Cadence dual secondary rings
      drawSweepArc(
        ctx,
        cx,
        cy,
        innerArcR,
        R * 0.042,
        degToRad(135),
        degToRad(220),
        clamp(evaluated.smoothedCadenceRpm / 120, 0.1, 1),
        false,
        'rgba(255,255,255,0.06)',
        'rgba(253, 186, 116, 0.85)'
      );
      drawSweepArc(
        ctx,
        cx,
        cy,
        innerArcR,
        R * 0.042,
        degToRad(45),
        degToRad(-40),
        hrPct,
        true,
        'rgba(255,255,255,0.06)',
        '#FB7185'
      );

      // Anchor badges
      drawArcIconBadge(
        ctx,
        cx + Math.cos(degToRad(134)) * outerArcR,
        cy + Math.sin(degToRad(134)) * outerArcR,
        21 * u,
        VELONG_ORANGE,
        '#FFFFFF',
        'speed',
        degToRad(45)
      );
      drawArcIconBadge(
        ctx,
        cx + Math.cos(degToRad(46)) * outerArcR,
        cy + Math.sin(degToRad(46)) * outerArcR,
        21 * u,
        VELONG_BLUE,
        '#FFFFFF',
        'bolt',
        degToRad(45)
      );

      // Top compass arc
      drawTopCompassArc(ctx, cx, cy, R, headingDeg, cardinal, u, {
        degreeColor: '#FDBA74',
        tickColor: '#94A3B8',
        pillBg: VELONG_BLUE,
        pillText: '#FFFFFF',
      });

      // Inner dark glass core
      const coreR = R * 0.68;
      ctx.fillStyle = 'rgba(9, 14, 24, 0.82)';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 1 * u;
      ctx.stroke();

      // Velong logo crest inside upper core + Power readout
      drawVelongLogo(ctx, cx - 14 * u, cy - coreR * 0.82, 28 * u, 16 * u);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pZone.color;
      ctx.font = `800 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${Math.round(evaluated.smoothedPowerW)}W · ${evaluated.wPerKg.toFixed(1)} W/KG`,
        cx,
        cy - coreR * 0.44
      );

      // Animated Aero-Tuck Road Cyclist with pulsing Velong Orange crank glow
      drawAnimatedCyclist(ctx, cx, cy + coreR * 0.01, R * 0.0108, {
        speedKph: evaluated.smoothedSpeedKph,
        cadenceRpm: evaluated.smoothedCadenceRpm,
        gradePct: gradePctVal,
        animSec,
        bodyColor: '#F8FAFC',
        farLegColor: 'rgba(148, 163, 184, 0.55)',
        frameColor: '#38BDF8',
        wheelRimColor: '#F8FAFC',
        spokeColor: 'rgba(148, 163, 184, 0.6)',
        accentSpokeColor: VELONG_ORANGE,
        roadColor: 'rgba(229, 115, 27, 0.65)',
        roadDashColor: '#38BDF8',
        crankGlowColor: 'rgba(229, 115, 27, 0.52)',
        aeroTuck: true,
      });

      // Bold Speed + unit
      const speedY = cy + coreR * 0.56;
      const speedStr = spd.val;
      ctx.font = `800 ${Math.round(28 * u)}px "Oswald", "Plus Jakarta Sans", sans-serif`;
      const sw = ctx.measureText(speedStr).width;
      ctx.font = `700 ${Math.round(11.5 * u)}px "Oswald", sans-serif`;
      const uw = ctx.measureText(spd.unit).width;
      const sx = cx - (sw + 4 * u + uw) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(28 * u)}px "Oswald", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(speedStr, sx, speedY);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `700 ${Math.round(11.5 * u)}px "Oswald", sans-serif`;
      ctx.fillText(spd.unit, sx + sw + 4 * u, speedY + 3 * u);

      // Pace + Distance on lower rim
      ctx.textAlign = 'center';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(9.8 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM · ${paceStr}`, cx, cy + R * 0.725);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(12.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${dist.val} ${dist.unit}`, cx, cy + R * 0.875);

      ctx.restore();
    });

    const wingW = Math.round(192 * u);
    const wingH = Math.round(90 * u);
    placeWidget('power', pad + dialSize + 12 * u, height - bottomSafe - wingH - 12 * u, wingW, wingH, (rx, ry, rw, rh) => {
      drawVelongWingPill(h, rx, ry, rw, rh, false, `TWIN ORBIT · Z${pZone.zone}`);
    });

    return true;
  }

  // =========================================================================
  // STYLE #78 — VELONG CLIMBPRO APEX DIAL
  // =========================================================================
  if (sid === 78) {
    const dialSize = Math.round(256 * u);
    const R = dialSize / 2;
    const baseY = height - bottomSafe - dialSize;

    placeWidget('speed', pad, baseY, dialSize, dialSize, (rx, ry, rw, rh) => {
      const cx = rx + rw / 2;
      const cy = ry + rh / 2;

      ctx.save();
      // Alpine dark slate glass disc
      ctx.fillStyle = 'rgba(15, 20, 28, 0.72)';
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1.2 * u;
      ctx.stroke();

      const arcR = R * 0.835;
      const arcThick = R * 0.145;

      // Left Arc: Thermal Grade % Heat Gauge
      const thermalGrad = ctx.createLinearGradient(cx - R, cy + R * 0.5, cx - R * 0.5, cy - R * 0.7);
      thermalGrad.addColorStop(0, '#10B981');
      thermalGrad.addColorStop(0.45, '#F59E0B');
      thermalGrad.addColorStop(0.75, VELONG_ORANGE);
      thermalGrad.addColorStop(1, '#EF4444');
      drawSweepArc(
        ctx,
        cx,
        cy,
        arcR,
        arcThick,
        degToRad(133),
        degToRad(224),
        gradeNorm,
        false,
        'rgba(255, 255, 255, 0.08)',
        thermalGrad,
        gradeColor
      );

      // Right Arc: Summit Altitude Progress in Velong Blue -> Sky
      const climbGrad = ctx.createLinearGradient(cx + R * 0.5, cy + R * 0.6, cx + R, cy - R * 0.5);
      climbGrad.addColorStop(0, VELONG_BLUE);
      climbGrad.addColorStop(1, '#38BDF8');
      drawSweepArc(
        ctx,
        cx,
        cy,
        arcR,
        arcThick,
        degToRad(47),
        degToRad(-44),
        elePct,
        true,
        'rgba(255, 255, 255, 0.08)',
        climbGrad,
        'rgba(56, 189, 248, 0.45)'
      );

      drawArcIconBadge(
        ctx,
        cx + Math.cos(degToRad(134)) * arcR,
        cy + Math.sin(degToRad(134)) * arcR,
        21 * u,
        gradeColor,
        '#FFFFFF',
        'grade',
        degToRad(45)
      );
      drawArcIconBadge(
        ctx,
        cx + Math.cos(degToRad(46)) * arcR,
        cy + Math.sin(degToRad(46)) * arcR,
        21 * u,
        VELONG_BLUE,
        '#FFFFFF',
        'mountain',
        degToRad(45)
      );

      drawTopCompassArc(ctx, cx, cy, R, headingDeg, cardinal, u, {
        degreeColor: '#F8FAFC',
        tickColor: '#CBD5E1',
        pillBg: 'rgba(229, 115, 27, 0.92)',
        pillText: '#FFFFFF',
      });

      // Inner climb core
      const innerR = R * 0.72;
      ctx.fillStyle = 'rgba(10, 15, 23, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1 * u;
      ctx.stroke();

      // Elevation + Grade + VAM Header
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = gradeColor;
      ctx.font = `800 ${Math.round(16 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${gradeSign}${gradePctVal.toFixed(1)}%`, cx, cy - innerR * 0.67);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${eleText} · ${Math.round(evaluated.sample.vam)} VAM`,
        cx,
        cy - innerR * 0.45
      );

      // Animated Climbing Cyclist (accentuated grade tilt + standing climb on steep ramps!)
      drawAnimatedCyclist(ctx, cx, cy - innerR * 0.01, R * 0.0112, {
        speedKph: evaluated.smoothedSpeedKph,
        cadenceRpm: evaluated.smoothedCadenceRpm,
        gradePct: gradePctVal,
        animSec,
        bodyColor: '#FFFFFF',
        farLegColor: 'rgba(203, 213, 225, 0.5)',
        frameColor: '#F8FAFC',
        wheelRimColor: '#FFFFFF',
        spokeColor: 'rgba(255, 255, 255, 0.52)',
        accentSpokeColor: gradeColor,
        roadColor: gradeColor,
        roadDashColor: '#FFFFFF',
        steepTiltBoost: true,
      });

      // Speed + Pace + Distance
      const speedY = cy + innerR * 0.56;
      const numStr = `${speedWhole}`;
      ctx.font = `800 ${Math.round(30 * u)}px "Oswald", sans-serif`;
      const nw = ctx.measureText(numStr).width;
      ctx.font = `700 ${Math.round(13 * u)}px "Oswald", sans-serif`;
      const uw = ctx.measureText(spd.unit).width;
      const sx = cx - (nw + 4 * u + uw) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(30 * u)}px "Oswald", sans-serif`;
      ctx.fillText(numStr, sx, speedY);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(13 * u)}px "Oswald", sans-serif`;
      ctx.fillText(spd.unit, sx + nw + 4 * u, speedY + 3 * u);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(paceStr, cx, cy + R * 0.625);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(12.8 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${dist.val} ${dist.unit}`, cx, cy + R * 0.805);

      drawVelongRimMedallion(ctx, cx, cy + R * 0.97, u, false);
      ctx.restore();
    });

    // Companion Velong ClimbPro Live Elevation Profile Card
    const climbW = Math.round(218 * u);
    const climbH = Math.round(84 * u);
    placeWidget('elevation', pad + dialSize + 12 * u, height - bottomSafe - climbH - 12 * u, climbW, climbH, (rx, ry, rw, rh) => {
      ctx.save();
      ctx.fillStyle = 'rgba(13, 18, 26, 0.84)';
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 12 * u);
      ctx.fill();
      ctx.strokeStyle = 'rgba(229, 115, 27, 0.45)';
      ctx.lineWidth = 1.2 * u;
      ctx.stroke();

      drawVelongLogo(ctx, rx + 10 * u, ry + 7 * u, 22 * u, 14 * u);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `800 ${Math.round(8.8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('VELONG CLIMBPRO', rx + 36 * u, ry + 14 * u);

      ctx.textAlign = 'right';
      ctx.fillStyle = gradeColor;
      ctx.font = `800 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, rx + rw - 10 * u, ry + 14 * u);

      drawElevationProfile(
        ctx,
        rx + 10 * u,
        ry + 26 * u,
        rw - 20 * u,
        rh - 34 * u,
        ride,
        evaluated,
        VELONG_ORANGE,
        { colorByGrade: true }
      );
      ctx.restore();
    });

    return true;
  }

  // =========================================================================
  // STYLE #79 — VELONG STEALTH CARBON RING (Segmented LED Telemetry Dial)
  // =========================================================================
  if (sid === 79) {
    const dialSize = Math.round(256 * u);
    const R = dialSize / 2;
    const baseY = height - bottomSafe - dialSize;

    placeWidget('speed', pad, baseY, dialSize, dialSize, (rx, ry, rw, rh) => {
      const cx = rx + rw / 2;
      const cy = ry + rh / 2;

      ctx.save();
      // Machined stealth carbon bezel
      const carbonGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      carbonGrad.addColorStop(0, 'rgba(24, 28, 36, 0.90)');
      carbonGrad.addColorStop(0.5, 'rgba(10, 12, 17, 0.92)');
      carbonGrad.addColorStop(1, 'rgba(22, 27, 36, 0.90)');
      ctx.fillStyle = carbonGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // Metallic rim highlight
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = 2.2 * u;
      ctx.stroke();

      // Segmented LED arc renderer
      const drawLedArc = (
        startDeg: number,
        endDeg: number,
        pct: number,
        segs: number,
        ccw: boolean,
        activeColorA: string,
        activeColorB: string
      ) => {
        const innerR = R * 0.76;
        const outerR = R * 0.91;
        const litCount = Math.max(1, Math.round(pct * segs));
        for (let i = 0; i < segs; i++) {
          const frac = i / (segs - 1);
          const deg = ccw
            ? startDeg - frac * (startDeg - endDeg)
            : startDeg + frac * (endDeg - startDeg);
          const a = degToRad(deg);
          const lit = i < litCount;
          ctx.strokeStyle = lit
            ? frac > 0.65
              ? activeColorB
              : activeColorA
            : 'rgba(255, 255, 255, 0.08)';
          ctx.lineWidth = 4.2 * u;
          ctx.lineCap = 'butt';
          if (lit) {
            ctx.shadowColor = frac > 0.65 ? activeColorB : activeColorA;
            ctx.shadowBlur = 5 * u;
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
          ctx.lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      };

      // Left LED Speed Arc (Velong Blue -> Cyan)
      drawLedArc(138, 222, speedPct, 18, false, VELONG_BLUE, '#38BDF8');
      // Right LED Heart-Rate / Effort Arc (Velong Orange -> Amber)
      drawLedArc(42, -42, hrPct, 18, true, VELONG_ORANGE, '#F43F5E');

      // Diamond badges at arc bases
      const badgeR = R * 0.835;
      drawArcIconBadge(
        ctx,
        cx + Math.cos(degToRad(132)) * badgeR,
        cy + Math.sin(degToRad(132)) * badgeR,
        19.5 * u,
        VELONG_BLUE,
        '#FFFFFF',
        'speed',
        degToRad(45)
      );
      drawArcIconBadge(
        ctx,
        cx + Math.cos(degToRad(48)) * badgeR,
        cy + Math.sin(degToRad(48)) * badgeR,
        19.5 * u,
        VELONG_ORANGE,
        '#FFFFFF',
        'heart',
        degToRad(45)
      );

      // Top compass with orange precision crosshair
      drawTopCompassArc(ctx, cx, cy, R, headingDeg, cardinal, u, {
        degreeColor: '#FFFFFF',
        tickColor: '#94A3B8',
        pillBg: '#090D14',
        pillText: '#FDBA74',
        pillBorder: VELONG_ORANGE,
        showPointer: true,
        pointerColor: VELONG_ORANGE,
      });

      // Inner carbon face
      const innerR = R * 0.705;
      ctx.fillStyle = 'rgba(7, 10, 15, 0.90)';
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1 * u;
      ctx.stroke();

      // Subtle crosshair ticks inside carbon dial
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1 * u;
      ctx.beginPath();
      ctx.moveTo(cx - innerR * 0.85, cy);
      ctx.lineTo(cx - innerR * 0.65, cy);
      ctx.moveTo(cx + innerR * 0.65, cy);
      ctx.lineTo(cx + innerR * 0.85, cy);
      ctx.stroke();

      // Top readout: Altitude + Grade
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `800 ${Math.round(14.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(eleText, cx, cy - innerR * 0.66);

      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9.2 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${gradeText} · ${Math.round(evaluated.smoothedHrBpm)} BPM`,
        cx,
        cy - innerR * 0.45
      );

      // Crisp white animated cyclist with glowing Velong Orange spokes
      drawAnimatedCyclist(ctx, cx, cy - innerR * 0.01, R * 0.011, {
        speedKph: evaluated.smoothedSpeedKph,
        cadenceRpm: evaluated.smoothedCadenceRpm,
        gradePct: gradePctVal,
        animSec,
        bodyColor: '#FFFFFF',
        farLegColor: 'rgba(148, 163, 184, 0.50)',
        frameColor: '#E2E8F0',
        wheelRimColor: '#FFFFFF',
        spokeColor: 'rgba(148, 163, 184, 0.55)',
        accentSpokeColor: VELONG_ORANGE,
        roadColor: 'rgba(56, 189, 248, 0.55)',
        roadDashColor: VELONG_ORANGE,
        crankGlowColor: 'rgba(12, 116, 188, 0.45)',
      });

      // Lower Speed + Watts/Pace + Distance
      const speedY = cy + innerR * 0.55;
      const numStr = `${speedWhole}`;
      ctx.font = `800 ${Math.round(31 * u)}px "Oswald", sans-serif`;
      const nw = ctx.measureText(numStr).width;
      ctx.font = `700 ${Math.round(13 * u)}px "Oswald", sans-serif`;
      const uw = ctx.measureText(spd.unit).width;
      const sx = cx - (nw + 4 * u + uw) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(31 * u)}px "Oswald", sans-serif`;
      ctx.fillText(numStr, sx, speedY);
      ctx.fillStyle = '#38BDF8';
      ctx.font = `700 ${Math.round(13 * u)}px "Oswald", sans-serif`;
      ctx.fillText(spd.unit, sx + nw + 4 * u, speedY + 3 * u);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(9.6 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${Math.round(evaluated.smoothedPowerW)}W · ${Math.round(evaluated.smoothedCadenceRpm)} RPM`,
        cx,
        cy + R * 0.625
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(12.8 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${dist.val} ${dist.unit}`, cx, cy + R * 0.805);

      drawVelongRimMedallion(ctx, cx, cy + R * 0.97, u, false);
      ctx.restore();
    });

    const wingW = Math.round(188 * u);
    const wingH = Math.round(90 * u);
    placeWidget('power', pad + dialSize + 12 * u, height - bottomSafe - wingH - 12 * u, wingW, wingH, (rx, ry, rw, rh) => {
      drawVelongWingPill(h, rx, ry, rw, rh, false, 'STEALTH CARBON');
    });

    return true;
  }

  // =========================================================================
  // STYLE #80 — VELONG PELOTON AERO HALO (Frosted Daylight Glass + Speed Streaks)
  // =========================================================================
  const dialSize = Math.round(256 * u);
  const R = dialSize / 2;
  const baseY = height - bottomSafe - dialSize;

  placeWidget('speed', pad, baseY, dialSize, dialSize, (rx, ry, rw, rh) => {
    const cx = rx + rw / 2;
    const cy = ry + rh / 2;

    ctx.save();
    // Outer translucent navy-slate halo ring
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();

    const arcR = R * 0.84;
    const arcThick = R * 0.145;

    // Left Velong Blue Speed Arc
    const blueGrad = ctx.createLinearGradient(cx - R, cy + R * 0.4, cx - R * 0.5, cy - R * 0.6);
    blueGrad.addColorStop(0, VELONG_BLUE);
    blueGrad.addColorStop(1, '#38BDF8');
    drawSweepArc(
      ctx,
      cx,
      cy,
      arcR,
      arcThick,
      degToRad(133),
      degToRad(224),
      speedPct,
      false,
      'rgba(255, 255, 255, 0.14)',
      blueGrad,
      'rgba(56, 189, 248, 0.45)'
    );

    // Right Velong Flame Orange Elevation/Grade Arc
    const flameGrad = ctx.createLinearGradient(cx + R * 0.5, cy + R * 0.6, cx + R, cy - R * 0.5);
    flameGrad.addColorStop(0, '#EA580C');
    flameGrad.addColorStop(0.55, VELONG_ORANGE);
    flameGrad.addColorStop(1, '#FBBF24');
    drawSweepArc(
      ctx,
      cx,
      cy,
      arcR,
      arcThick,
      degToRad(47),
      degToRad(-44),
      Math.max(0.18, Math.max(elePct, gradeNorm)),
      true,
      'rgba(255, 255, 255, 0.14)',
      flameGrad,
      'rgba(229, 115, 27, 0.45)'
    );

    drawArcIconBadge(
      ctx,
      cx + Math.cos(degToRad(134)) * arcR,
      cy + Math.sin(degToRad(134)) * arcR,
      20.5 * u,
      VELONG_BLUE,
      '#FFFFFF',
      'speed',
      degToRad(45)
    );
    drawArcIconBadge(
      ctx,
      cx + Math.cos(degToRad(46)) * arcR,
      cy + Math.sin(degToRad(46)) * arcR,
      20.5 * u,
      VELONG_ORANGE,
      '#FFFFFF',
      'mountain',
      degToRad(45)
    );

    // Top compass arc
    drawTopCompassArc(ctx, cx, cy, R, headingDeg, cardinal, u, {
      degreeColor: '#FFFFFF',
      tickColor: '#E2E8F0',
      pillBg: '#FFFFFF',
      pillText: '#0F172A',
    });

    // Inner Frosted Daylight-Glass Disc (ultra-legible in bright sun!)
    const innerR = R * 0.725;
    const frostGrad = ctx.createRadialGradient(cx, cy - innerR * 0.25, 8 * u, cx, cy, innerR);
    frostGrad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
    frostGrad.addColorStop(1, 'rgba(236, 243, 250, 0.88)');
    ctx.fillStyle = frostGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(12, 116, 188, 0.35)';
    ctx.lineWidth = 1.4 * u;
    ctx.stroke();

    // Elevation & Grade Header in crisp ink/orange
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = VELONG_ORANGE;
    ctx.font = `800 ${Math.round(15 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(eleText, cx, cy - innerR * 0.67);

    ctx.fillStyle = '#334155';
    ctx.font = `800 ${Math.round(9.4 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(gradeText, cx, cy - innerR * 0.46);

    // Animated Sprinting Road Cyclist with Aero Speed Streaks
    drawAnimatedCyclist(ctx, cx, cy - innerR * 0.01, R * 0.011, {
      speedKph: evaluated.smoothedSpeedKph,
      cadenceRpm: evaluated.smoothedCadenceRpm,
      gradePct: gradePctVal,
      animSec,
      bodyColor: '#0F172A',
      farLegColor: 'rgba(71, 85, 105, 0.55)',
      frameColor: VELONG_BLUE,
      wheelRimColor: '#0F172A',
      spokeColor: 'rgba(15, 23, 42, 0.45)',
      accentSpokeColor: VELONG_ORANGE,
      roadColor: 'rgba(15, 23, 42, 0.35)',
      roadDashColor: VELONG_BLUE,
      aeroStreaks: true,
      aeroTuck: true,
    });

    // Lower Dark-Ink Speed + Pace + Distance
    const speedY = cy + innerR * 0.55;
    const numStr = `${speedWhole}`;
    ctx.font = `800 ${Math.round(31 * u)}px "Oswald", sans-serif`;
    const nw = ctx.measureText(numStr).width;
    ctx.font = `700 ${Math.round(13 * u)}px "Oswald", sans-serif`;
    const uw = ctx.measureText(spd.unit).width;
    const sx = cx - (nw + 4 * u + uw) / 2;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 ${Math.round(31 * u)}px "Oswald", sans-serif`;
    ctx.fillText(numStr, sx, speedY);
    ctx.fillStyle = VELONG_BLUE;
    ctx.font = `700 ${Math.round(13 * u)}px "Oswald", sans-serif`;
    ctx.fillText(spd.unit, sx + nw + 4 * u, speedY + 3 * u);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `800 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(paceStr, cx, cy + innerR * 0.84);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(12.8 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(`${dist.val} ${dist.unit}`, cx, cy + R * 0.81);

    drawVelongRimMedallion(ctx, cx, cy + R * 0.97, u, true);
    ctx.restore();
  });

  const wingW = Math.round(188 * u);
  const wingH = Math.round(90 * u);
  placeWidget('power', pad + dialSize + 12 * u, height - bottomSafe - wingH - 12 * u, wingW, wingH, (rx, ry, rw, rh) => {
    drawVelongWingPill(h, rx, ry, rw, rh, true, 'PELOTON AERO HALO');
  });

  return true;
}
